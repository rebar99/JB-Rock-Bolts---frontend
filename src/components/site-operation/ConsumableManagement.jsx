import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    ArrowDownToLine,
    ArrowLeftRight,
    ArrowUpFromLine,
    BarChart3,
    FileSpreadsheet,
    FilterX,
    Layers,
    Pencil,
    Plus,
    Printer,
    Trash2,
    Upload,
} from "lucide-react";
import { toast } from "sonner";
import { siteApi } from "@/lib/siteOperationApi";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import ColumnFilterDropdown from "@/components/ui/ColumnFilterDropdown";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/format";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";

const DEFAULT_SIZES = [
    { key: "16mm", received_label: "2.5/16mm", dispatch_label: "2.5mm" },
    { key: "20mm", received_label: "3.0/20mm", dispatch_label: "3.0mm" },
    { key: "25mm", received_label: "3.5/25mm", dispatch_label: "3.5mm" },
    { key: "32mm", received_label: "4.0/32mm", dispatch_label: "4.0mm" },
    { key: "40mm", received_label: "4.5/36,40mm", dispatch_label: "4.5mm" },
];

const MONTHS = [
    { value: "", label: "All Months" },
    { value: 1, label: "January" }, { value: 2, label: "February" }, { value: 3, label: "March" },
    { value: 4, label: "April" }, { value: 5, label: "May" }, { value: 6, label: "June" },
    { value: 7, label: "July" }, { value: 8, label: "August" }, { value: 9, label: "September" },
    { value: 10, label: "October" }, { value: 11, label: "November" }, { value: 12, label: "December" },
];

const sumQtysMap = (qtysObj) =>
    Object.values(qtysObj || {}).reduce((acc, v) => acc + (parseFloat(v) || 0), 0);

const parseQtysMap = (qtysObj) => {
    const out = {};
    Object.entries(qtysObj || {}).forEach(([k, v]) => {
        out[k] = parseFloat(v) || 0;
    });
    return out;
};

const REC_COL_DEFAULTS = {
    received_date: 120,
    received_from: 160,
    total_qty: 90,
    remarks: 160,
    audit: 160,
    actions: 96,
};

const DIS_COL_DEFAULTS = {
    dispatch_date: 120,
    make: 130,
    total_qty: 90,
    delivery_site: 150,
    audit: 160,
    actions: 96,
};

const BAL_COL_DEFAULTS = {
    category_name: 180,
    total_stock: 110,
    delete: 72,
};

const SIZE_COL_DEFAULT = 96;

const getRecCellVal = (r, key) => {
    if (key.startsWith("sz:")) return String(r.qtys?.[key.slice(3)] ?? 0);
    switch (key) {
        case "received_date": return r.received_date || "";
        case "received_from": return r.received_from || "";
        case "total_qty": return String(r.total_qty ?? 0);
        case "remarks": return r.remarks || "";
        case "audit": return r.created_by || "";
        default: return "";
    }
};

const getDisCellVal = (d, key) => {
    if (key.startsWith("sz:")) return String(d.qtys?.[key.slice(3)] ?? 0);
    switch (key) {
        case "dispatch_date": return d.dispatch_date || "";
        case "make": return d.make || "";
        case "total_qty": return String(d.total_qty ?? 0);
        case "delivery_site": return d.delivery_site || "";
        case "audit": return d.created_by || "";
        default: return "";
    }
};

const getBalCellVal = (r, key) => {
    if (key.startsWith("sz:")) return String(r.qtys?.[key.slice(3)] ?? 0);
    switch (key) {
        case "category_name": return r.category_name || "";
        case "total_stock": return String(r.total_stock ?? 0);
        default: return "";
    }
};

const isNumericKey = (key) => key.startsWith("sz:") || key === "total_qty" || key === "total_stock";

function buildUniqueValues(rows, keys, getter) {
    const out = {};
    keys.forEach((k) => {
        const arr = Array.from(new Set(rows.map((r) => getter(r, k))));
        if (isNumericKey(k)) {
            arr.sort((a, b) => Number(a) - Number(b));
        } else {
            arr.sort((a, b) => a.localeCompare(b));
        }
        out[k] = arr;
    });
    return out;
}

function applyColFiltersAndSort(rows, filters, sortKey, sortDir, getter) {
    let result = rows;
    Object.entries(filters).forEach(([k, allowed]) => {
        if (Array.isArray(allowed)) {
            const set = new Set(allowed);
            result = result.filter((r) => set.has(getter(r, k)));
        }
    });
    if (sortKey) {
        result = [...result].sort((a, b) => {
            const av = getter(a, sortKey);
            const bv = getter(b, sortKey);
            const cmp = isNumericKey(sortKey)
                ? Number(av) - Number(bv)
                : av.localeCompare(bv);
            return sortDir === "desc" ? -cmp : cmp;
        });
    }
    return result;
}

export default function ConsumableManagement() {
    const qc = useQueryClient();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    const [viewMode, setViewMode] = useState("ledger");
    const [selectedCatId, setSelectedCatId] = useState(null);
    const [ledgerTab, setLedgerTab] = useState("received");

    const [filterMonth, setFilterMonth] = useState(now.getMonth() + 1);
    const [filterYear, setFilterYear] = useState(now.getFullYear());
    const [filterFy, setFilterFy] = useState("");
    const [filterStartDate, setFilterStartDate] = useState("");
    const [filterEndDate, setFilterEndDate] = useState("");

    const years = useMemo(() => {
        const y = now.getFullYear();
        return [y - 2, y - 1, y, y + 1];
    }, []);

    const { data: perms } = useQuery({ queryKey: ["so-perms"], queryFn: siteApi.getPermissions });
    const isAdmin = Boolean(perms?.is_admin);

    const { data: chaserSizes = DEFAULT_SIZES } = useQuery({
        queryKey: ["chaser-sizes"],
        queryFn: siteApi.getChaserSizes,
    });

    const { data: categories = [] } = useQuery({
        queryKey: ["chaser-categories"],
        queryFn: siteApi.getChaserCategories,
    });

    const activeCat = useMemo(() => {
        if (!categories.length) return null;
        return categories.find((c) => c.id === selectedCatId) || categories[0];
    }, [categories, selectedCatId]);

    const { data: deliverySites = [] } = useQuery({
        queryKey: ["chaser-delivery-sites"],
        queryFn: siteApi.getChaserDeliverySites,
    });

    const { data: balanceData } = useQuery({
        queryKey: ["chaser-balance"],
        queryFn: siteApi.getChaserBalanceStock,
    });

    const { data: receivedRows = [] } = useQuery({
        queryKey: ["chaser-received", activeCat?.id, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getChaserReceived({
                category_id: activeCat?.id,
                month: filterMonth || undefined,
                year: filterYear || undefined,
            }),
        enabled: Boolean(activeCat?.id),
    });

    const { data: dispatchRows = [] } = useQuery({
        queryKey: ["chaser-dispatch", activeCat?.id, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getChaserDispatch({
                category_id: activeCat?.id,
                month: filterMonth || undefined,
                year: filterYear || undefined,
            }),
        enabled: Boolean(activeCat?.id),
    });

    const { data: transferRows = [] } = useQuery({
        queryKey: ["chaser-transfers", activeCat?.id, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getChaserTransfers({
                category_id: activeCat?.id,
                month: filterMonth || undefined,
                year: filterYear || undefined,
            }),
        enabled: Boolean(activeCat?.id),
    });

    const { data: reportData, isLoading: loadingReport } = useQuery({
        queryKey: ["chaser-report", selectedCatId, filterMonth, filterYear, filterFy, filterStartDate, filterEndDate],
        queryFn: () =>
            siteApi.getChaserMonthlyReport({
                category_id: selectedCatId || undefined,
                month: filterFy || filterStartDate ? undefined : (filterMonth || undefined),
                year: filterFy || filterStartDate ? undefined : (filterYear || undefined),
                fy: filterFy || undefined,
                start_date: filterStartDate || undefined,
                end_date: filterEndDate || undefined,
            }),
        enabled: viewMode === "report",
    });

    const invalidateAll = () => {
        qc.invalidateQueries({ queryKey: ["chaser-sizes"] });
        qc.invalidateQueries({ queryKey: ["chaser-categories"] });
        qc.invalidateQueries({ queryKey: ["chaser-balance"] });
        qc.invalidateQueries({ queryKey: ["chaser-received"] });
        qc.invalidateQueries({ queryKey: ["chaser-dispatch"] });
        qc.invalidateQueries({ queryKey: ["chaser-transfers"] });
        qc.invalidateQueries({ queryKey: ["chaser-report"] });
    };

    // ── Column Resize, Filter & Sort State ──
    const { widths: recWidths, startResize: startRecResize } = useResizableColumns("colw:chaser-received-v1", REC_COL_DEFAULTS);
    const [recFilters, setRecFilters] = useState({});
    const [recSortKey, setRecSortKey] = useState(null);
    const [recSortDir, setRecSortDir] = useState("asc");
    const handleRecSort = (k, d) => { setRecSortKey(d ? k : null); setRecSortDir(d || "asc"); };
    const hasRecFilters = useMemo(() => Object.values(recFilters).some(Array.isArray), [recFilters]);

    const { widths: disWidths, startResize: startDisResize } = useResizableColumns("colw:chaser-dispatch-v1", DIS_COL_DEFAULTS);
    const [disFilters, setDisFilters] = useState({});
    const [disSortKey, setDisSortKey] = useState(null);
    const [disSortDir, setDisSortDir] = useState("asc");
    const handleDisSort = (k, d) => { setDisSortKey(d ? k : null); setDisSortDir(d || "asc"); };
    const hasDisFilters = useMemo(() => Object.values(disFilters).some(Array.isArray), [disFilters]);

    const { widths: balWidths, startResize: startBalResize } = useResizableColumns("colw:chaser-balance-v1", BAL_COL_DEFAULTS);
    const [balFilters, setBalFilters] = useState({});
    const [balSortKey, setBalSortKey] = useState(null);
    const [balSortDir, setBalSortDir] = useState("asc");
    const handleBalSort = (k, d) => { setBalSortKey(d ? k : null); setBalSortDir(d || "asc"); };
    const hasBalFilters = useMemo(() => Object.values(balFilters).some(Array.isArray), [balFilters]);

    const recUniqueValues = useMemo(() => {
        const keys = ["received_date", "received_from", ...chaserSizes.map((s) => `sz:${s.key}`), "total_qty", "remarks", "audit"];
        return buildUniqueValues(receivedRows, keys, getRecCellVal);
    }, [receivedRows, chaserSizes]);

    const displayedReceivedRows = useMemo(
        () => applyColFiltersAndSort(receivedRows, recFilters, recSortKey, recSortDir, getRecCellVal),
        [receivedRows, recFilters, recSortKey, recSortDir]
    );

    const disUniqueValues = useMemo(() => {
        const keys = ["dispatch_date", "make", ...chaserSizes.map((s) => `sz:${s.key}`), "total_qty", "delivery_site", "audit"];
        return buildUniqueValues(dispatchRows, keys, getDisCellVal);
    }, [dispatchRows, chaserSizes]);

    const displayedDispatchRows = useMemo(
        () => applyColFiltersAndSort(dispatchRows, disFilters, disSortKey, disSortDir, getDisCellVal),
        [dispatchRows, disFilters, disSortKey, disSortDir]
    );

    const balanceSizes = useMemo(
        () => balanceData?.sizes || chaserSizes.map((s) => s.key),
        [balanceData, chaserSizes]
    );

    const balanceRows = useMemo(() => balanceData?.rows || [], [balanceData]);

    const balUniqueValues = useMemo(() => {
        const keys = ["category_name", ...balanceSizes.map((sz) => `sz:${sz}`), "total_stock"];
        return buildUniqueValues(balanceRows, keys, getBalCellVal);
    }, [balanceRows, balanceSizes]);

    const displayedBalanceRows = useMemo(
        () => applyColFiltersAndSort(balanceRows, balFilters, balSortKey, balSortDir, getBalCellVal),
        [balanceRows, balFilters, balSortKey, balSortDir]
    );

    // ── Modals State ──
    const [recModal, setRecModal] = useState(false);
    const [editRecId, setEditRecId] = useState(null);
    const [recForm, setRecForm] = useState({
        category_id: "",
        received_date: todayStr,
        received_from: "",
        qtys: {},
        remarks: "",
    });

    const [disModal, setDisModal] = useState(false);
    const [editDisId, setEditDisId] = useState(null);
    const [disForm, setDisForm] = useState({
        category_id: "",
        dispatch_date: todayStr,
        make: "",
        qtys: {},
        delivery_site: "",
        remarks: "",
    });

    const [trModal, setTrModal] = useState(false);
    const [trForm, setTrForm] = useState({
        category_id: "",
        transfer_date: todayStr,
        transfer_type: "OUT",
        from_location: "Siliguri",
        to_location: "",
        qtys: {},
        remarks: "",
    });

    const [catModal, setCatModal] = useState(false);
    const [catForm, setCatForm] = useState({ name: "", default_makes: "", has_transfer: true });

    const [sizeModal, setSizeModal] = useState(false);
    const [sizeForm, setSizeForm] = useState({ key: "", received_label: "", dispatch_label: "" });

    const [siteModal, setSiteModal] = useState(false);
    const [newSiteName, setNewSiteName] = useState("");

    const [importModal, setImportModal] = useState(false);
    const [importing, setImporting] = useState(false);
    const [downloadingExcel, setDownloadingExcel] = useState(false);

    // Mutations
    const saveRecMut = useMutation({
        mutationFn: (p) => (editRecId ? siteApi.updateChaserReceived(editRecId, p) : siteApi.createChaserReceived(p)),
        onSuccess: () => {
            toast.success(editRecId ? "Received entry updated." : "Received entry saved.");
            setRecModal(false);
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const delRecMut = useMutation({
        mutationFn: (id) => siteApi.deleteChaserReceived(id),
        onSuccess: () => { toast.success("Received entry deleted."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });

    const saveDisMut = useMutation({
        mutationFn: (p) => (editDisId ? siteApi.updateChaserDispatch(editDisId, p) : siteApi.createChaserDispatch(p)),
        onSuccess: () => {
            toast.success(editDisId ? "Dispatch updated." : "Dispatch saved & stock deducted.");
            setDisModal(false);
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const delDisMut = useMutation({
        mutationFn: (id) => siteApi.deleteChaserDispatch(id),
        onSuccess: () => { toast.success("Dispatch deleted."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });

    const saveTrMut = useMutation({
        mutationFn: (p) => siteApi.createChaserTransfer(p),
        onSuccess: () => {
            toast.success("Stock transfer recorded.");
            setTrModal(false);
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const delTrMut = useMutation({
        mutationFn: (id) => siteApi.deleteChaserTransfer(id),
        onSuccess: () => { toast.success("Transfer deleted."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });

    const saveCatMut = useMutation({
        mutationFn: (p) => siteApi.createChaserCategory(p),
        onSuccess: () => {
            toast.success("Category created.");
            setCatModal(false);
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const delCatMut = useMutation({
        mutationFn: (id) => siteApi.deleteChaserCategory(id),
        onSuccess: () => {
            toast.success("Category deleted.");
            setSelectedCatId(null);
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const addSizeMut = useMutation({
        mutationFn: (p) => siteApi.addChaserSize(p),
        onSuccess: () => {
            toast.success("Size added.");
            setSizeForm({ key: "", received_label: "", dispatch_label: "" });
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const delSizeMut = useMutation({
        mutationFn: (key) => siteApi.deleteChaserSize(key),
        onSuccess: () => {
            toast.success("Size removed.");
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const saveSiteMut = useMutation({
        mutationFn: (name) => siteApi.addChaserDeliverySite(name),
        onSuccess: (res) => {
            toast.success("Delivery site added.");
            setSiteModal(false);
            setNewSiteName("");
            qc.invalidateQueries({ queryKey: ["chaser-delivery-sites"] });
            setDisForm((prev) => ({ ...prev, delivery_site: res.name }));
        },
        onError: (e) => toast.error(e.message),
    });

    const disCat = useMemo(
        () => categories.find((c) => String(c.id) === String(disForm.category_id)) || activeCat,
        [categories, disForm.category_id, activeCat]
    );

    const openAddReceived = () => {
        setEditRecId(null);
        setRecForm({ category_id: String(activeCat?.id || ""), received_date: todayStr, received_from: "", qtys: {}, remarks: "" });
        setRecModal(true);
    };

    const openAddDispatch = () => {
        setEditDisId(null);
        const cat = activeCat;
        setDisForm({
            category_id: String(cat?.id || ""),
            dispatch_date: todayStr,
            make: cat?.makes_list?.[0] || cat?.name || "",
            qtys: {},
            delivery_site: "",
            remarks: "",
        });
        setDisModal(true);
    };

    const openAddTransfer = () => {
        const landies = categories.find((c) => c.has_transfer) || activeCat;
        setTrForm({
            category_id: String(landies?.id || ""),
            transfer_date: todayStr,
            transfer_type: "OUT",
            from_location: "Siliguri",
            to_location: "",
            qtys: {},
            remarks: "",
        });
        setTrModal(true);
    };

    const handleImportExcel = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setImporting(true);
        try {
            const res = await siteApi.importChaserExcel(file);
            toast.success(`Imported: ${res.imported.received} Received, ${res.imported.dispatch} Dispatch, ${res.imported.transfer} Transfers`);
            setImportModal(false);
            invalidateAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setImporting(false);
        }
    };

    const handlePrintReport = () => {
        if (!reportData) return;
        const rSizes = reportData.sizes || chaserSizes;
        const blocks = reportData.sections
            .map((sec) => {
                const headerSizes = rSizes.map((s) => `<th colspan="4">${s.key}</th>`).join("");
                const subHeaders = rSizes.map(() => `<th>Rec</th><th>Dis</th><th>Trf</th><th>Bal</th>`).join("");
                const bodyRows = (sec.daily_rows || [])
                    .map((dr) => {
                        const cells = rSizes
                            .map((s) => {
                                const v = dr.sizes?.[s.key] || {};
                                return `<td>${v.rec || 0}</td><td>${v.dis || 0}</td><td>${v.trf || 0}</td><td><b>${v.bal ?? 0}</b></td>`;
                            })
                            .join("");
                        return `<tr><td><b>${dr.date}</b></td>${cells}<td class="tot">${dr.row_total}</td></tr>`;
                    })
                    .join("");
                const footerCols = rSizes
                    .map((s) => {
                        const netTrf = (sec.transfer_in[s.key] ?? 0) - (sec.transfer_out[s.key] ?? 0);
                        return `<td>${sec.total_received[s.key] ?? 0}</td><td>${sec.total_dispatch[s.key] ?? 0}</td><td>${netTrf}</td><td>${sec.closing_balance[s.key] ?? 0}</td>`;
                    })
                    .join("");

                return `
                    <div class="section">
                        <div class="meta">
                            <div><b>Category:</b> ${sec.category_name}</div>
                            <div><b>Period:</b> ${reportData.period_label}</div>
                            <div><b>Opening Stock:</b> ${sec.opening_stock.total}</div>
                            <div><b>Total Received:</b> ${sec.total_received.total}</div>
                            <div><b>Total Dispatch:</b> ${sec.total_dispatch.total}</div>
                            <div><b>Closing Balance:</b> ${sec.closing_balance.total}</div>
                        </div>
                        <table>
                            <thead>
                                <tr><th rowspan="2">DATE</th>${headerSizes}<th rowspan="2">TOTAL BAL</th></tr>
                                <tr class="sub">${subHeaders}</tr>
                            </thead>
                            <tbody>
                                ${bodyRows}
                                <tr class="tfoot"><td>TOTAL</td>${footerCols}<td>${sec.closing_balance.total}</td></tr>
                            </tbody>
                        </table>
                    </div>
                `;
            })
            .join("");

        const html = `
            <html><head><title>Consumable Monthly Report - ${reportData.period_label}</title>
            <style>
                @page { size: A4 landscape; margin: 5mm; }
                * { box-sizing: border-box; }
                body { font-family: Arial, sans-serif; font-size: 8px; color: #0f172a; margin: 0; }
                .company-hdr { display: flex; align-items: center; border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; margin-bottom: 4px; }
                .company-hdr img { height: 40px; }
                .company-info { flex: 1; text-align: center; padding-right: 40px; }
                .company-name { color: #c00000; font-size: 13px; font-weight: bold; }
                .company-addr { font-size: 8.5px; font-weight: 600; }
                .section { margin-bottom: 10px; page-break-after: always; }
                .section:last-child { page-break-after: auto; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 9.5px; border: 1px solid #cbd5e1; padding: 4px 8px; background: #f8fafc; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #94a3b8; padding: 1.5px 3px; text-align: center; line-height: 1.15; }
                th { background: #1e293b; color: #fff; font-size: 7.5px; }
                .sub th { background: #334155; font-size: 7px; }
                .tot { background: #eff6ff; font-weight: bold; }
                .tfoot td { background: #e2e8f0; font-weight: bold; }
            </style></head><body>
                <div class="company-hdr">
                    <img src="${jbEngineeringLogo}" alt="Logo" />
                    <div class="company-info">
                        <div class="company-name">RE-BAR COUPLERS INDIA PRIVATE LIMITED</div>
                        <div>(An ISO 9001-14001-45001 certified Company)</div>
                        <div class="company-addr">10 A &amp; B, 23, Industrial Area at Village Nangal Jarialan Distt. Una -Himachal Pradesh-177212 INDIA</div>
                    </div>
                </div>
                ${blocks}
            </body></html>
        `;
        const iframe = document.createElement("iframe");
        iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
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

    const reportSizes = reportData?.sizes || chaserSizes;

    return (
        <div className="space-y-5">
            {/* Top Action Bar */}
            <Card>
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-bold">Consumable Management</h2>
                            <p className="text-xs text-muted-foreground">
                                Category-wise Received Details, Dispatch Details &amp; Balance Stock
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {viewMode !== "ledger" && (
                                <Button size="sm" className="h-8 px-2.5 text-xs" variant="outline" onClick={() => setViewMode("ledger")}>
                                    ← Back
                                </Button>
                            )}
                            <Button size="sm" className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white" onClick={openAddReceived}>
                                <Plus className="h-3.5 w-3.5 mr-1" /> Add
                            </Button>
                            <Button size="sm" className="h-8 px-2.5 text-xs bg-blue-600 hover:bg-blue-700 text-white" onClick={openAddDispatch}>
                                <Plus className="h-3.5 w-3.5 mr-1" /> Add Dispatch
                            </Button>
                            <Button size="sm" className="h-8 px-2.5 text-xs" variant={viewMode === "balance" ? "default" : "outline"} onClick={() => setViewMode((v) => (v === "balance" ? "ledger" : "balance"))}>
                                <Layers className="h-3.5 w-3.5 mr-1" /> Balance Stock
                            </Button>
                            <Button size="sm" className="h-8 px-2.5 text-xs" variant={viewMode === "report" ? "default" : "outline"} onClick={() => setViewMode((v) => (v === "report" ? "ledger" : "report"))}>
                                <BarChart3 className="h-3.5 w-3.5 mr-1" /> Monthly Report
                            </Button>
                            <Button size="sm" className="h-8 px-2 text-xs" variant="outline" onClick={() => setSizeModal(true)}>
                                <Plus className="h-3.5 w-3.5 mr-1" /> Size
                            </Button>
                            {isAdmin && (
                                <Button
                                    size="sm"
                                    className="h-8 px-2 text-xs"
                                    variant="outline"
                                    onClick={() => {
                                        setCatForm({ name: "", default_makes: "", has_transfer: true });
                                        setCatModal(true);
                                    }}
                                >
                                    <Plus className="h-3.5 w-3.5 mr-1" /> Category
                                </Button>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* VIEW 1: CATEGORY-WISE STOCK LEDGER */}
            {viewMode === "ledger" && activeCat && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <h3 className="text-base font-bold">{activeCat.name} — Stock Ledger</h3>
                            <select
                                value={activeCat.id}
                                onChange={(e) => setSelectedCatId(Number(e.target.value))}
                                className="h-9 rounded-md border bg-background px-2.5 text-sm"
                            >
                                {categories.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="flex gap-2">
                            <select
                                value={filterMonth}
                                onChange={(e) => setFilterMonth(e.target.value ? Number(e.target.value) : "")}
                                className="h-9 rounded-md border bg-background px-2.5 text-sm"
                            >
                                {MONTHS.map((m) => <option key={m.label} value={m.value}>{m.label}</option>)}
                            </select>
                            <select
                                value={filterYear}
                                onChange={(e) => setFilterYear(Number(e.target.value))}
                                className="h-9 rounded-md border bg-background px-2.5 text-sm"
                            >
                                {years.map((y) => <option key={y} value={y}>{y}</option>)}
                            </select>
                        </div>
                    </div>

                    <Tabs value={ledgerTab} onValueChange={setLedgerTab}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <TabsList>
                                <TabsTrigger value="received">
                                    <ArrowDownToLine className="h-3.5 w-3.5 mr-1.5" /> Received Details ({displayedReceivedRows.length}{hasRecFilters ? ` / ${receivedRows.length}` : ""})
                                </TabsTrigger>
                                <TabsTrigger value="dispatch">
                                    <ArrowUpFromLine className="h-3.5 w-3.5 mr-1.5" /> Dispatch Details ({displayedDispatchRows.length}{hasDisFilters ? ` / ${dispatchRows.length}` : ""})
                                </TabsTrigger>
                            </TabsList>
                            {ledgerTab === "received" && hasRecFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setRecFilters({})}
                                    className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                                >
                                    <FilterX className="h-3.5 w-3.5 mr-1.5" /> Clear Column Filters
                                </Button>
                            )}
                            {ledgerTab === "dispatch" && hasDisFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setDisFilters({})}
                                    className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                                >
                                    <FilterX className="h-3.5 w-3.5 mr-1.5" /> Clear Column Filters
                                </Button>
                            )}
                        </div>

                        {/* Received Details */}
                        <TabsContent value="received" className="mt-3">
                            <Card>
                                <CardContent className="p-0 overflow-x-auto">
                                    <table className="w-full text-sm table-fixed">
                                        <thead className="bg-emerald-50 border-b">
                                            <tr>
                                                {[
                                                    { key: "received_date", label: "Received Date", alignClass: "text-left px-3" },
                                                    { key: "received_from", label: "Received From", alignClass: "text-left px-3" },
                                                    ...chaserSizes.map((s) => ({ key: `sz:${s.key}`, label: s.received_label, alignClass: "text-right px-3" })),
                                                    { key: "total_qty", label: "Total", alignClass: "text-right px-3" },
                                                    { key: "remarks", label: "Remarks", alignClass: "text-left px-3" },
                                                    { key: "audit", label: "Activity", alignClass: "text-left px-3" },
                                                    { key: "actions", label: "Actions", alignClass: "text-center px-3" },
                                                ].map(({ key, label, alignClass }) => {
                                                    const w = recWidths[key] ?? (key.startsWith("sz:") ? SIZE_COL_DEFAULT : 120);
                                                    return (
                                                        <th
                                                            key={key}
                                                            style={{ width: w, minWidth: w, maxWidth: w }}
                                                            className={cn("relative py-2.5 border-r border-emerald-200/70 last:border-r-0 select-none group/col", alignClass)}
                                                        >
                                                            {key === "actions" ? (
                                                                <span className="truncate block font-semibold">{label}</span>
                                                            ) : (
                                                                <ColumnFilterDropdown
                                                                    label={label}
                                                                    colKey={key}
                                                                    allValues={recUniqueValues[key] || []}
                                                                    activeFilters={recFilters}
                                                                    setActiveFilters={setRecFilters}
                                                                    sortKey={recSortKey}
                                                                    sortDir={recSortDir}
                                                                    onSort={handleRecSort}
                                                                    align={alignClass.includes("text-right") ? "right" : alignClass.includes("text-center") ? "center" : "left"}
                                                                />
                                                            )}
                                                            <div
                                                                onMouseDown={startRecResize(key)}
                                                                className="absolute right-0 top-0 bottom-0 w-2.5 cursor-col-resize z-20 flex items-center justify-center hover:bg-blue-500/20 group/handle"
                                                                title="Drag to resize column"
                                                            >
                                                                <div className="w-[2px] h-full bg-blue-400/70 group-hover/handle:bg-blue-600 group-hover/handle:w-[3px] transition-all" />
                                                            </div>
                                                        </th>
                                                    );
                                                })}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {displayedReceivedRows.length === 0 ? (
                                                <tr>
                                                    <td colSpan={6 + chaserSizes.length} className="p-6 text-center text-muted-foreground">
                                                        {hasRecFilters ? "No received entries match the selected column filters." : "No received entries for this period."}
                                                    </td>
                                                </tr>
                                            ) : (
                                                displayedReceivedRows.map((r) => (
                                                    <tr key={r.id} className="border-b hover:bg-muted/30">
                                                        <td style={{ width: recWidths.received_date, minWidth: recWidths.received_date, maxWidth: recWidths.received_date }} className="p-3 whitespace-nowrap truncate">{r.received_date}</td>
                                                        <td style={{ width: recWidths.received_from, minWidth: recWidths.received_from, maxWidth: recWidths.received_from }} className="p-3 font-medium truncate" title={r.received_from || ""}>{r.received_from}</td>
                                                        {chaserSizes.map((s) => {
                                                            const k = `sz:${s.key}`;
                                                            const w = recWidths[k] ?? SIZE_COL_DEFAULT;
                                                            return <td key={s.key} style={{ width: w, minWidth: w, maxWidth: w }} className="p-3 text-right truncate">{r.qtys?.[s.key] ?? 0}</td>;
                                                        })}
                                                        <td style={{ width: recWidths.total_qty, minWidth: recWidths.total_qty, maxWidth: recWidths.total_qty }} className="p-3 text-right font-bold text-emerald-700 truncate">{r.total_qty}</td>
                                                        <td style={{ width: recWidths.remarks, minWidth: recWidths.remarks, maxWidth: recWidths.remarks }} className="p-3 text-xs truncate" title={r.remarks || ""}>{r.remarks || "-"}</td>
                                                        <td style={{ width: recWidths.audit, minWidth: recWidths.audit, maxWidth: recWidths.audit }} className="p-3 text-xs text-muted-foreground">
                                                            <div className="truncate" title={r.created_by || ""}>{r.created_by}</div>
                                                            <div className="truncate">{fmtDateTime(r.created_at)}</div>
                                                        </td>
                                                        <td style={{ width: recWidths.actions, minWidth: recWidths.actions, maxWidth: recWidths.actions }} className="p-3 text-center whitespace-nowrap">
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                onClick={() => {
                                                                    setEditRecId(r.id);
                                                                    const qObj = {};
                                                                    chaserSizes.forEach((s) => { qObj[s.key] = String(r.qtys?.[s.key] ?? 0); });
                                                                    setRecForm({
                                                                        category_id: String(r.category_id),
                                                                        received_date: r.received_date,
                                                                        received_from: r.received_from,
                                                                        qtys: qObj,
                                                                        remarks: r.remarks || "",
                                                                    });
                                                                    setRecModal(true);
                                                                }}
                                                            >
                                                                <Pencil className="h-4 w-4 text-blue-600" />
                                                            </Button>
                                                            {isAdmin && (
                                                                <Button size="icon" variant="ghost" onClick={() => window.confirm("Delete this received entry?") && delRecMut.mutate(r.id)}>
                                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                                </Button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        {/* Dispatch Details */}
                        <TabsContent value="dispatch" className="mt-3">
                            <Card>
                                <CardContent className="p-0 overflow-x-auto">
                                    <table className="w-full text-sm table-fixed">
                                        <thead className="bg-blue-50 border-b">
                                            <tr>
                                                {[
                                                    { key: "dispatch_date", label: "Dispatch Date", alignClass: "text-left px-3" },
                                                    { key: "make", label: "Make", alignClass: "text-left px-3" },
                                                    ...chaserSizes.map((s) => ({ key: `sz:${s.key}`, label: s.dispatch_label, alignClass: "text-right px-3" })),
                                                    { key: "total_qty", label: "Total", alignClass: "text-right px-3" },
                                                    { key: "delivery_site", label: "Delivery Site", alignClass: "text-left px-3" },
                                                    { key: "audit", label: "Activity", alignClass: "text-left px-3" },
                                                    { key: "actions", label: "Actions", alignClass: "text-center px-3" },
                                                ].map(({ key, label, alignClass }) => {
                                                    const w = disWidths[key] ?? (key.startsWith("sz:") ? SIZE_COL_DEFAULT : 120);
                                                    return (
                                                        <th
                                                            key={key}
                                                            style={{ width: w, minWidth: w, maxWidth: w }}
                                                            className={cn("relative py-2.5 border-r border-blue-200/70 last:border-r-0 select-none group/col", alignClass)}
                                                        >
                                                            {key === "actions" ? (
                                                                <span className="truncate block font-semibold">{label}</span>
                                                            ) : (
                                                                <ColumnFilterDropdown
                                                                    label={label}
                                                                    colKey={key}
                                                                    allValues={disUniqueValues[key] || []}
                                                                    activeFilters={disFilters}
                                                                    setActiveFilters={setDisFilters}
                                                                    sortKey={disSortKey}
                                                                    sortDir={disSortDir}
                                                                    onSort={handleDisSort}
                                                                    align={alignClass.includes("text-right") ? "right" : alignClass.includes("text-center") ? "center" : "left"}
                                                                />
                                                            )}
                                                            <div
                                                                onMouseDown={startDisResize(key)}
                                                                className="absolute right-0 top-0 bottom-0 w-2.5 cursor-col-resize z-20 flex items-center justify-center hover:bg-blue-500/20 group/handle"
                                                                title="Drag to resize column"
                                                            >
                                                                <div className="w-[2px] h-full bg-blue-400/70 group-hover/handle:bg-blue-600 group-hover/handle:w-[3px] transition-all" />
                                                            </div>
                                                        </th>
                                                    );
                                                })}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {displayedDispatchRows.length === 0 ? (
                                                <tr>
                                                    <td colSpan={6 + chaserSizes.length} className="p-6 text-center text-muted-foreground">
                                                        {hasDisFilters ? "No dispatch entries match the selected column filters." : "No dispatch entries for this period."}
                                                    </td>
                                                </tr>
                                            ) : (
                                                displayedDispatchRows.map((d) => (
                                                    <tr key={d.id} className="border-b hover:bg-muted/30">
                                                        <td style={{ width: disWidths.dispatch_date, minWidth: disWidths.dispatch_date, maxWidth: disWidths.dispatch_date }} className="p-3 whitespace-nowrap truncate">{d.dispatch_date}</td>
                                                        <td style={{ width: disWidths.make, minWidth: disWidths.make, maxWidth: disWidths.make }} className="p-3 font-medium truncate" title={d.make || ""}>{d.make}</td>
                                                        {chaserSizes.map((s) => {
                                                            const k = `sz:${s.key}`;
                                                            const w = disWidths[k] ?? SIZE_COL_DEFAULT;
                                                            return <td key={s.key} style={{ width: w, minWidth: w, maxWidth: w }} className="p-3 text-right truncate">{d.qtys?.[s.key] ?? 0}</td>;
                                                        })}
                                                        <td style={{ width: disWidths.total_qty, minWidth: disWidths.total_qty, maxWidth: disWidths.total_qty }} className="p-3 text-right font-bold text-blue-700 truncate">{d.total_qty}</td>
                                                        <td style={{ width: disWidths.delivery_site, minWidth: disWidths.delivery_site, maxWidth: disWidths.delivery_site }} className="p-3 truncate" title={d.delivery_site || ""}>{d.delivery_site}</td>
                                                        <td style={{ width: disWidths.audit, minWidth: disWidths.audit, maxWidth: disWidths.audit }} className="p-3 text-xs text-muted-foreground">
                                                            <div className="truncate" title={d.created_by || ""}>{d.created_by}</div>
                                                            <div className="truncate">{fmtDateTime(d.created_at)}</div>
                                                        </td>
                                                        <td style={{ width: disWidths.actions, minWidth: disWidths.actions, maxWidth: disWidths.actions }} className="p-3 text-center whitespace-nowrap">
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                onClick={() => {
                                                                    setEditDisId(d.id);
                                                                    const qObj = {};
                                                                    chaserSizes.forEach((s) => { qObj[s.key] = String(d.qtys?.[s.key] ?? 0); });
                                                                    setDisForm({
                                                                        category_id: String(d.category_id),
                                                                        dispatch_date: d.dispatch_date,
                                                                        make: d.make,
                                                                        qtys: qObj,
                                                                        delivery_site: d.delivery_site,
                                                                        remarks: d.remarks || "",
                                                                    });
                                                                    setDisModal(true);
                                                                }}
                                                            >
                                                                <Pencil className="h-4 w-4 text-blue-600" />
                                                            </Button>
                                                            {isAdmin && (
                                                                <Button size="icon" variant="ghost" onClick={() => window.confirm("Delete this dispatch entry?") && delDisMut.mutate(d.id)}>
                                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                                </Button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        {/* Transfers */}
                        <TabsContent value="transfer" className="mt-3">
                            <Card>
                                <CardContent className="p-0 overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="bg-amber-50 border-b">
                                            <tr>
                                                <th className="p-3 text-left">Transfer Date</th>
                                                <th className="p-3 text-left">Type</th>
                                                <th className="p-3 text-left">From → To</th>
                                                {chaserSizes.map((s) => <th key={s.key} className="p-3 text-right">{s.key}</th>)}
                                                <th className="p-3 text-right">Total</th>
                                                <th className="p-3 text-left">Remarks</th>
                                                <th className="p-3 text-center">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {transferRows.length === 0 ? (
                                                <tr><td colSpan={6 + chaserSizes.length} className="p-6 text-center text-muted-foreground">No transfer records found.</td></tr>
                                            ) : (
                                                transferRows.map((t) => (
                                                    <tr key={t.id} className="border-b hover:bg-muted/30">
                                                        <td className="p-3 whitespace-nowrap">{t.transfer_date}</td>
                                                        <td className="p-3">
                                                            <Badge variant={t.transfer_type === "IN" ? "default" : "secondary"}>
                                                                {t.transfer_type === "IN" ? "Transfer In" : "Transfer Out"}
                                                            </Badge>
                                                        </td>
                                                        <td className="p-3 font-medium">{t.from_location} → {t.to_location}</td>
                                                        {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{t.qtys?.[s.key] ?? 0}</td>)}
                                                        <td className="p-3 text-right font-bold">{t.total_qty}</td>
                                                        <td className="p-3 text-xs">{t.remarks || "-"}</td>
                                                        <td className="p-3 text-center">
                                                            {isAdmin && (
                                                                <Button size="icon" variant="ghost" onClick={() => window.confirm("Delete this transfer?") && delTrMut.mutate(t.id)}>
                                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                                </Button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        {/* Category Balance Summary */}
                        <TabsContent value="balance" className="mt-3">
                            <Card>
                                <CardContent className="p-0 overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="bg-muted/60 border-b">
                                            <tr>
                                                <th className="p-3 text-left">Metric</th>
                                                {chaserSizes.map((s) => <th key={s.key} className="p-3 text-right">{s.key}</th>)}
                                                <th className="p-3 text-right">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr className="border-b bg-emerald-50/40">
                                                <td className="p-3 font-medium">Total Received</td>
                                                {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{activeCat.received[s.key] ?? 0}</td>)}
                                                <td className="p-3 text-right font-bold">{activeCat.received.total}</td>
                                            </tr>
                                            <tr className="border-b bg-blue-50/40">
                                                <td className="p-3 font-medium">Total Dispatch</td>
                                                {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{activeCat.dispatch[s.key] ?? 0}</td>)}
                                                <td className="p-3 text-right font-bold">{activeCat.dispatch.total}</td>
                                            </tr>
                                            <tr className="border-b">
                                                <td className="p-3 font-medium">Transfer In</td>
                                                {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{activeCat.transfer_in[s.key] ?? 0}</td>)}
                                                <td className="p-3 text-right font-bold">{activeCat.transfer_in.total}</td>
                                            </tr>
                                            <tr className="border-b">
                                                <td className="p-3 font-medium">Transfer Out</td>
                                                {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{activeCat.transfer_out[s.key] ?? 0}</td>)}
                                                <td className="p-3 text-right font-bold">{activeCat.transfer_out.total}</td>
                                            </tr>
                                            <tr className="bg-amber-50 font-bold">
                                                <td className="p-3">Balance Stock</td>
                                                {chaserSizes.map((s) => <td key={s.key} className="p-3 text-right">{activeCat.balance[s.key] ?? 0}</td>)}
                                                <td className="p-3 text-right text-teal-700">{activeCat.balance.total}</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </div>
            )}

            {/* VIEW 2: BALANCE STOCK (ALL CATEGORIES) */}
            {viewMode === "balance" && (
                <Card>
                    <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
                        <div>
                            <CardTitle className="text-base">Category-wise Balance Stock</CardTitle>
                            <p className="text-xs text-muted-foreground">
                                Formula: Balance Stock = Total Received - Total Dispatch + Transfer In - Transfer Out
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {hasBalFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setBalFilters({})}
                                    className="h-8 px-2.5 text-xs text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                                >
                                    <FilterX className="h-3.5 w-3.5 mr-1.5" /> Clear Column Filters
                                </Button>
                            )}
                            <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs shrink-0" onClick={() => setViewMode("ledger")}>
                                ← Back to Stock Ledger
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0 overflow-x-auto">
                        <table className="w-full text-sm table-fixed">
                            <thead className="bg-muted/60 border-b">
                                <tr>
                                    {[
                                        { key: "category_name", label: "Category", alignClass: "text-left px-3" },
                                        ...balanceSizes.map((sz) => ({ key: `sz:${sz}`, label: sz, alignClass: "text-right px-3" })),
                                        { key: "total_stock", label: "Total Stock", alignClass: "text-right px-3" },
                                        ...(isAdmin ? [{ key: "delete", label: "Delete", alignClass: "text-center px-3" }] : []),
                                    ].map(({ key, label, alignClass }) => {
                                        const w = balWidths[key] ?? (key.startsWith("sz:") ? SIZE_COL_DEFAULT : 120);
                                        return (
                                            <th
                                                key={key}
                                                style={{ width: w, minWidth: w, maxWidth: w }}
                                                className={cn("relative py-2.5 border-r border-border/60 last:border-r-0 select-none group/col", alignClass)}
                                            >
                                                {key === "delete" ? (
                                                    <span className="truncate block font-semibold">{label}</span>
                                                ) : (
                                                    <ColumnFilterDropdown
                                                        label={label}
                                                        colKey={key}
                                                        allValues={balUniqueValues[key] || []}
                                                        activeFilters={balFilters}
                                                        setActiveFilters={setBalFilters}
                                                        sortKey={balSortKey}
                                                        sortDir={balSortDir}
                                                        onSort={handleBalSort}
                                                        align={alignClass.includes("text-right") ? "right" : alignClass.includes("text-center") ? "center" : "left"}
                                                    />
                                                )}
                                                <div
                                                    onMouseDown={startBalResize(key)}
                                                    className="absolute right-0 top-0 bottom-0 w-2.5 cursor-col-resize z-20 flex items-center justify-center hover:bg-blue-500/20 group/handle"
                                                    title="Drag to resize column"
                                                >
                                                    <div className="w-[2px] h-full bg-blue-400/70 group-hover/handle:bg-blue-600 group-hover/handle:w-[3px] transition-all" />
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {displayedBalanceRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={balanceSizes.length + (isAdmin ? 3 : 2)} className="p-6 text-center text-muted-foreground">
                                            {hasBalFilters ? "No categories match the selected column filters." : "No balance stock data found."}
                                        </td>
                                    </tr>
                                ) : (
                                    displayedBalanceRows.map((r) => (
                                        <tr key={r.category_id} className="border-b hover:bg-muted/30">
                                            <td style={{ width: balWidths.category_name, minWidth: balWidths.category_name, maxWidth: balWidths.category_name }} className="p-3 font-semibold truncate" title={r.category_name || ""}>{r.category_name}</td>
                                            {balanceSizes.map((sz) => {
                                                const k = `sz:${sz}`;
                                                const w = balWidths[k] ?? SIZE_COL_DEFAULT;
                                                return <td key={sz} style={{ width: w, minWidth: w, maxWidth: w }} className="p-3 text-right truncate">{r.qtys?.[sz] ?? 0}</td>;
                                            })}
                                            <td style={{ width: balWidths.total_stock, minWidth: balWidths.total_stock, maxWidth: balWidths.total_stock }} className="p-3 text-right font-bold text-teal-700 truncate">{r.total_stock}</td>
                                            {isAdmin && (
                                                <td style={{ width: balWidths.delete, minWidth: balWidths.delete, maxWidth: balWidths.delete }} className="p-3 text-center">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        title={`Delete ${r.category_name}`}
                                                        onClick={() =>
                                                            window.confirm(`Delete category "${r.category_name}"?`) &&
                                                            delCatMut.mutate(r.category_id)
                                                        }
                                                    >
                                                        <Trash2 className="h-4 w-4 text-red-500" />
                                                    </Button>
                                                </td>
                                            )}
                                        </tr>
                                    ))
                                )}
                                {balanceData?.grand_total && (
                                    <tr className="bg-slate-100 font-bold">
                                        <td style={{ width: balWidths.category_name, minWidth: balWidths.category_name, maxWidth: balWidths.category_name }} className="p-3 truncate">GRAND TOTAL</td>
                                        {balanceSizes.map((sz) => {
                                            const k = `sz:${sz}`;
                                            const w = balWidths[k] ?? SIZE_COL_DEFAULT;
                                            return <td key={sz} style={{ width: w, minWidth: w, maxWidth: w }} className="p-3 text-right truncate">{balanceData.grand_total[sz] ?? 0}</td>;
                                        })}
                                        <td style={{ width: balWidths.total_stock, minWidth: balWidths.total_stock, maxWidth: balWidths.total_stock }} className="p-3 text-right text-teal-800 truncate">{balanceData.grand_total.total}</td>
                                        {isAdmin && <td style={{ width: balWidths.delete, minWidth: balWidths.delete, maxWidth: balWidths.delete }} className="p-3"></td>}
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </CardContent>
                </Card>
            )}

            {/* VIEW 3: EXCEL-LIKE MONTHLY / YEARLY / FY REPORT */}
            {viewMode === "report" && (
                <div className="space-y-4">
                    <Card>
                        <CardContent className="p-4 flex flex-wrap items-end justify-between gap-3">
                            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 flex-1">
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">Category</label>
                                    <select
                                        value={selectedCatId || ""}
                                        onChange={(e) => setSelectedCatId(e.target.value ? Number(e.target.value) : null)}
                                        className="h-9 w-full rounded border bg-background px-2 text-sm"
                                    >
                                        <option value="">All Categories</option>
                                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">Month</label>
                                    <select
                                        value={filterMonth}
                                        onChange={(e) => { setFilterMonth(e.target.value ? Number(e.target.value) : ""); setFilterFy(""); }}
                                        className="h-9 w-full rounded border bg-background px-2 text-sm"
                                    >
                                        {MONTHS.map((m) => <option key={m.label} value={m.value}>{m.label}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">Year</label>
                                    <select
                                        value={filterYear}
                                        onChange={(e) => { setFilterYear(Number(e.target.value)); setFilterFy(""); }}
                                        className="h-9 w-full rounded border bg-background px-2 text-sm"
                                    >
                                        {years.map((y) => <option key={y} value={y}>{y}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">Financial Year</label>
                                    <select value={filterFy} onChange={(e) => setFilterFy(e.target.value)} className="h-9 w-full rounded border bg-background px-2 text-sm">
                                        <option value="">None</option>
                                        <option value="2025-2026">FY 2025-2026</option>
                                        <option value="2026-2027">FY 2026-2027</option>
                                        <option value="2027-2028">FY 2027-2028</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">From Date</label>
                                    <input type="date" value={filterStartDate} onChange={(e) => setFilterStartDate(e.target.value)} className="h-9 w-full rounded border px-2 text-sm" />
                                </div>
                                <div>
                                    <label className="text-xs text-muted-foreground block mb-1">To Date</label>
                                    <input type="date" value={filterEndDate} onChange={(e) => setFilterEndDate(e.target.value)} className="h-9 w-full rounded border px-2 text-sm" />
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" onClick={handlePrintReport}>
                                    <Printer className="h-4 w-4 mr-1.5" /> Print / PDF
                                </Button>
                                <Button
                                    size="sm"
                                    disabled={downloadingExcel}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                    onClick={async () => {
                                        setDownloadingExcel(true);
                                        try {
                                            await siteApi.downloadChaserMonthlyExcel({
                                                category_id: selectedCatId || undefined,
                                                month: filterFy || filterStartDate ? undefined : (filterMonth || undefined),
                                                year: filterFy || filterStartDate ? undefined : (filterYear || undefined),
                                                fy: filterFy || undefined,
                                                start_date: filterStartDate || undefined,
                                                end_date: filterEndDate || undefined,
                                            });
                                            toast.success("Excel downloaded.");
                                        } catch (err) {
                                            toast.error(err.message);
                                        } finally {
                                            setDownloadingExcel(false);
                                        }
                                    }}
                                >
                                    <FileSpreadsheet className="h-4 w-4 mr-1.5" /> {downloadingExcel ? "Downloading..." : "Download Excel"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    {loadingReport ? (
                        <Card><CardContent className="p-6 text-center text-muted-foreground">Generating report...</CardContent></Card>
                    ) : (
                        (reportData?.sections || []).map((sec) => (
                            <div key={sec.category_id} className="space-y-3">
                                <Card>
                                    <CardHeader className="pb-3 bg-muted/30 border-b">
                                        <div className="flex flex-wrap justify-between gap-3 text-xs sm:text-sm">
                                            <span><strong>Category:</strong> {sec.category_name}</span>
                                            <span><strong>Period:</strong> {reportData?.period_label}</span>
                                            <span><strong>Opening Stock:</strong> {sec.opening_stock.total}</span>
                                            <span><strong>Total Received:</strong> {sec.total_received.total}</span>
                                            <span><strong>Total Dispatch:</strong> {sec.total_dispatch.total}</span>
                                            <span><strong>Closing Balance:</strong> {sec.closing_balance.total}</span>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="p-0 overflow-x-auto">
                                        <table className="w-full text-xs border-collapse">
                                            <thead>
                                                <tr className="bg-slate-800 text-white">
                                                    <th rowSpan={2} className="border border-slate-600 p-2 sticky left-0 bg-slate-800 z-10 min-w-[92px]">DATE</th>
                                                    {reportSizes.map((s) => (
                                                        <th key={s.key} colSpan={4} className="border border-slate-600 p-1.5 text-center">{s.key}</th>
                                                    ))}
                                                    <th rowSpan={2} className="border border-slate-600 p-2 bg-slate-900">TOTAL BAL</th>
                                                </tr>
                                                <tr className="bg-slate-700 text-white text-[10px]">
                                                    {reportSizes.map((s) => (
                                                        <>
                                                            <th key={`${s.key}-r`} className="border border-slate-600 p-1">Rec</th>
                                                            <th key={`${s.key}-d`} className="border border-slate-600 p-1">Dis</th>
                                                            <th key={`${s.key}-t`} className="border border-slate-600 p-1">Trf</th>
                                                            <th key={`${s.key}-b`} className="border border-slate-600 p-1">Bal</th>
                                                        </>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(sec.daily_rows || []).map((dr) => (
                                                    <tr key={dr.iso_date} className="hover:bg-muted/40">
                                                        <td className="border p-1.5 font-medium text-center sticky left-0 bg-background">{dr.date}</td>
                                                        {reportSizes.map((s) => {
                                                            const v = dr.sizes?.[s.key] || {};
                                                            return (
                                                                <>
                                                                    <td key={`${dr.iso_date}-${s.key}-r`} className="border p-1.5 text-center">{v.rec || 0}</td>
                                                                    <td key={`${dr.iso_date}-${s.key}-d`} className="border p-1.5 text-center">{v.dis || 0}</td>
                                                                    <td key={`${dr.iso_date}-${s.key}-t`} className="border p-1.5 text-center">{v.trf || 0}</td>
                                                                    <td key={`${dr.iso_date}-${s.key}-b`} className="border p-1.5 text-center font-semibold bg-amber-50/40">{v.bal ?? 0}</td>
                                                                </>
                                                            );
                                                        })}
                                                        <td className="border p-1.5 text-center font-bold bg-blue-50/70">{dr.row_total}</td>
                                                    </tr>
                                                ))}
                                                <tr className="bg-slate-200 font-bold">
                                                    <td className="border p-2 text-center sticky left-0 bg-slate-200">TOTAL</td>
                                                    {reportSizes.map((s) => {
                                                        const netTrf = (sec.transfer_in[s.key] ?? 0) - (sec.transfer_out[s.key] ?? 0);
                                                        return (
                                                            <>
                                                                <td key={`tot-${s.key}-r`} className="border p-1.5 text-center">{sec.total_received[s.key] ?? 0}</td>
                                                                <td key={`tot-${s.key}-d`} className="border p-1.5 text-center">{sec.total_dispatch[s.key] ?? 0}</td>
                                                                <td key={`tot-${s.key}-t`} className="border p-1.5 text-center">{netTrf}</td>
                                                                <td key={`tot-${s.key}-b`} className="border p-1.5 text-center">{sec.closing_balance[s.key] ?? 0}</td>
                                                            </>
                                                        );
                                                    })}
                                                    <td className="border p-2 text-center bg-blue-100">{sec.closing_balance.total}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </CardContent>
                                </Card>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* MODAL: ADD / EDIT RECEIVED */}
            <Dialog open={recModal} onOpenChange={setRecModal}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>{editRecId ? "Edit Received Entry" : "Add Chaser Received"}</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveRecMut.mutate({
                                category_id: Number(recForm.category_id),
                                received_date: recForm.received_date,
                                received_from: recForm.received_from,
                                qtys: parseQtysMap(recForm.qtys),
                                remarks: recForm.remarks || null,
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Category *</label>
                                <select required className="h-9 w-full rounded border px-2 text-sm" value={recForm.category_id} onChange={(e) => setRecForm({ ...recForm, category_id: e.target.value })}>
                                    <option value="">Select Category</option>
                                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Received Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={recForm.received_date} onChange={(e) => setRecForm({ ...recForm, received_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Received From *</label>
                                <input type="text" required placeholder="e.g. Rebar-SLG" className="h-9 w-full rounded border px-2 text-sm" value={recForm.received_from} onChange={(e) => setRecForm({ ...recForm, received_from: e.target.value })} />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-emerald-50/50 p-3 rounded-lg border">
                            {chaserSizes.map((s) => (
                                <div key={s.key}>
                                    <label className="text-[11px] font-medium block mb-1">{s.received_label}</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        placeholder="0"
                                        className="h-9 w-full rounded border px-2 text-sm bg-white"
                                        value={recForm.qtys[s.key] ?? ""}
                                        onChange={(e) => setRecForm({ ...recForm, qtys: { ...recForm.qtys, [s.key]: e.target.value } })}
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="flex items-center justify-between text-sm">
                            <input
                                type="text"
                                placeholder="Remarks (optional)"
                                className="h-9 flex-1 mr-3 rounded border px-2.5 text-sm"
                                value={recForm.remarks}
                                onChange={(e) => setRecForm({ ...recForm, remarks: e.target.value })}
                            />
                            <div className="font-bold text-emerald-700 whitespace-nowrap">
                                Total: {sumQtysMap(recForm.qtys)}
                            </div>
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setRecModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveRecMut.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                {saveRecMut.isPending ? "Saving..." : "Save Received"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: ADD / EDIT DISPATCH */}
            <Dialog open={disModal} onOpenChange={setDisModal}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>{editDisId ? "Edit Dispatch Entry" : "Add Chaser Dispatch"}</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveDisMut.mutate({
                                category_id: Number(disForm.category_id),
                                dispatch_date: disForm.dispatch_date,
                                make: disForm.make,
                                qtys: parseQtysMap(disForm.qtys),
                                delivery_site: disForm.delivery_site,
                                remarks: disForm.remarks || null,
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Category *</label>
                                <select
                                    required
                                    className="h-9 w-full rounded border px-2 text-sm"
                                    value={disForm.category_id}
                                    onChange={(e) => {
                                        const c = categories.find((x) => String(x.id) === e.target.value);
                                        setDisForm({ ...disForm, category_id: e.target.value, make: c?.makes_list?.[0] || c?.name || "" });
                                    }}
                                >
                                    <option value="">Select Category</option>
                                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Dispatch Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={disForm.dispatch_date} onChange={(e) => setDisForm({ ...disForm, dispatch_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Make *</label>
                                {disCat?.makes_list?.length > 0 ? (
                                    <select required className="h-9 w-full rounded border px-2 text-sm" value={disForm.make} onChange={(e) => setDisForm({ ...disForm, make: e.target.value })}>
                                        {disCat.makes_list.map((m) => <option key={m} value={m}>{m}</option>)}
                                    </select>
                                ) : (
                                    <input type="text" required className="h-9 w-full rounded border px-2 text-sm" value={disForm.make} onChange={(e) => setDisForm({ ...disForm, make: e.target.value })} />
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-blue-50/50 p-3 rounded-lg border">
                            {chaserSizes.map((s) => {
                                const avail = disCat?.balance?.[s.key] ?? 0;
                                return (
                                    <div key={s.key}>
                                        <label className="text-[11px] font-medium block">
                                            {s.dispatch_label} <span className="text-teal-700 font-bold">(Bal: {avail})</span>
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            placeholder="0"
                                            className="h-9 w-full rounded border px-2 text-sm bg-white mt-1"
                                            value={disForm.qtys[s.key] ?? ""}
                                            onChange={(e) => setDisForm({ ...disForm, qtys: { ...disForm.qtys, [s.key]: e.target.value } })}
                                        />
                                    </div>
                                );
                            })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-xs font-medium">Delivery Site *</label>
                                    {isAdmin && (
                                        <button type="button" onClick={() => setSiteModal(true)} className="text-[11px] text-blue-600 hover:underline">
                                            + Add Site
                                        </button>
                                    )}
                                </div>
                                <select required className="h-9 w-full rounded border px-2 text-sm" value={disForm.delivery_site} onChange={(e) => setDisForm({ ...disForm, delivery_site: e.target.value })}>
                                    <option value="">Select Delivery Site</option>
                                    {deliverySites.map((s) => <option key={s} value={s}>{s}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Remarks</label>
                                <input type="text" placeholder="Optional remarks" className="h-9 w-full rounded border px-2 text-sm" value={disForm.remarks} onChange={(e) => setDisForm({ ...disForm, remarks: e.target.value })} />
                            </div>
                        </div>

                        <div className="text-right font-bold text-blue-700 text-sm">
                            Total Dispatch: {sumQtysMap(disForm.qtys)}
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDisModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveDisMut.isPending} className="bg-blue-600 hover:bg-blue-700 text-white">
                                {saveDisMut.isPending ? "Saving..." : "Save Dispatch"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: STOCK TRANSFER */}
            <Dialog open={trModal} onOpenChange={setTrModal}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>Stock Transfer (Sided to Sided)</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveTrMut.mutate({
                                category_id: Number(trForm.category_id),
                                transfer_date: trForm.transfer_date,
                                transfer_type: trForm.transfer_type,
                                from_location: trForm.from_location,
                                to_location: trForm.to_location,
                                qtys: parseQtysMap(trForm.qtys),
                                remarks: trForm.remarks || null,
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Category *</label>
                                <select required className="h-9 w-full rounded border px-2 text-sm" value={trForm.category_id} onChange={(e) => setTrForm({ ...trForm, category_id: e.target.value })}>
                                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Transfer Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={trForm.transfer_date} onChange={(e) => setTrForm({ ...trForm, transfer_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Transfer Direction *</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={trForm.transfer_type} onChange={(e) => setTrForm({ ...trForm, transfer_type: e.target.value })}>
                                    <option value="OUT">Transfer Out (Decrease Stock)</option>
                                    <option value="IN">Transfer In (Increase Stock)</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">From Location *</label>
                                <input type="text" required className="h-9 w-full rounded border px-2 text-sm" value={trForm.from_location} onChange={(e) => setTrForm({ ...trForm, from_location: e.target.value })} />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="text-xs font-medium block mb-1">To Location *</label>
                                <input type="text" required placeholder="e.g. Sided / Site B" className="h-9 w-full rounded border px-2 text-sm" value={trForm.to_location} onChange={(e) => setTrForm({ ...trForm, to_location: e.target.value })} />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-amber-50/50 p-3 rounded-lg border">
                            {chaserSizes.map((s) => (
                                <div key={s.key}>
                                    <label className="text-[11px] font-medium block mb-1">{s.key}</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        placeholder="0"
                                        className="h-9 w-full rounded border px-2 text-sm bg-white"
                                        value={trForm.qtys[s.key] ?? ""}
                                        onChange={(e) => setTrForm({ ...trForm, qtys: { ...trForm.qtys, [s.key]: e.target.value } })}
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="flex items-center justify-between text-sm">
                            <input type="text" placeholder="Remarks" className="h-9 flex-1 mr-3 rounded border px-2.5 text-sm" value={trForm.remarks} onChange={(e) => setTrForm({ ...trForm, remarks: e.target.value })} />
                            <span className="font-bold text-amber-700">Total: {sumQtysMap(trForm.qtys)}</span>
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setTrModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveTrMut.isPending} className="bg-amber-600 hover:bg-amber-700 text-white">Save Transfer</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: ADD / MANAGE CHASER SIZES */}
            <Dialog open={sizeModal} onOpenChange={setSizeModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Add / Manage Chaser Sizes</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!sizeForm.key.trim()) return;
                            addSizeMut.mutate({
                                key: sizeForm.key.trim(),
                                received_label: sizeForm.received_label.trim() || sizeForm.key.trim(),
                                dispatch_label: sizeForm.dispatch_label.trim() || sizeForm.key.trim(),
                            });
                        }}
                        className="space-y-2.5"
                    >
                        <div className="grid grid-cols-3 gap-2">
                            <input
                                required
                                placeholder="Size (e.g. 50mm)"
                                className="h-9 rounded border px-2.5 text-sm"
                                value={sizeForm.key}
                                onChange={(e) => setSizeForm({ ...sizeForm, key: e.target.value })}
                            />
                            <input
                                placeholder="Received Label"
                                className="h-9 rounded border px-2.5 text-sm"
                                value={sizeForm.received_label}
                                onChange={(e) => setSizeForm({ ...sizeForm, received_label: e.target.value })}
                            />
                            <input
                                placeholder="Dispatch Label"
                                className="h-9 rounded border px-2.5 text-sm"
                                value={sizeForm.dispatch_label}
                                onChange={(e) => setSizeForm({ ...sizeForm, dispatch_label: e.target.value })}
                            />
                        </div>
                        <Button type="submit" disabled={addSizeMut.isPending} className="w-full bg-teal-600 hover:bg-teal-700 text-white">
                            {addSizeMut.isPending ? "Adding..." : "Add Size"}
                        </Button>
                    </form>
                    <div className="space-y-1.5 pt-2 max-h-60 overflow-y-auto">
                        {chaserSizes.map((s) => (
                            <div key={s.key} className="flex items-center justify-between rounded border px-3 py-1.5 text-sm">
                                <div>
                                    <span className="font-semibold">{s.key}</span>
                                    <span className="text-xs text-muted-foreground ml-2">
                                        (Rec: {s.received_label} | Dis: {s.dispatch_label})
                                    </span>
                                </div>
                                {isAdmin && chaserSizes.length > 1 && (
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        onClick={() => window.confirm(`Remove size ${s.key}?`) && delSizeMut.mutate(s.key)}
                                    >
                                        <Trash2 className="h-4 w-4 text-red-500" />
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

            {/* MODAL: ADD CATEGORY */}
            <Dialog open={catModal} onOpenChange={setCatModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Add Category</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveCatMut.mutate(catForm);
                        }}
                        className="space-y-3"
                    >
                        <div>
                            <label className="text-xs font-medium block mb-1">Category Name *</label>
                            <input required className="h-9 w-full rounded border px-2.5 text-sm" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Configurable Make Options (comma-separated)</label>
                            <input placeholder="e.g. JB Engg,GOLD" className="h-9 w-full rounded border px-2.5 text-sm" value={catForm.default_makes} onChange={(e) => setCatForm({ ...catForm, default_makes: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setCatModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveCatMut.isPending}>Create Category</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: ADD DELIVERY SITE */}
            <Dialog open={siteModal} onOpenChange={setSiteModal}>
                <DialogContent className="max-w-sm">
                    <DialogHeader><DialogTitle>Add New Delivery Site</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (newSiteName.trim()) saveSiteMut.mutate(newSiteName.trim());
                        }}
                        className="space-y-3"
                    >
                        <input required placeholder="Delivery Site Name" className="h-9 w-full rounded border px-2.5 text-sm" value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} />
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setSiteModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveSiteMut.isPending}>Add Site</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: IMPORT EXCEL */}
            <Dialog open={importModal} onOpenChange={setImportModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Import Chaser Excel (.xlsx)</DialogTitle></DialogHeader>
                    <div className="space-y-3 text-sm">
                        <p className="text-xs text-muted-foreground">
                            Upload <strong>Chaser Details – Siliguri 026-027.xlsx</strong> to import Received, Dispatch, and Sided Transfer records into their respective Chaser Categories.
                        </p>
                        <label className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 cursor-pointer hover:bg-muted/30">
                            <Upload className="h-6 w-6 text-teal-600 mb-2" />
                            <span className="font-medium">{importing ? "Importing..." : "Click to select .xlsx file"}</span>
                            <input type="file" accept=".xlsx" className="hidden" disabled={importing} onChange={handleImportExcel} />
                        </label>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
