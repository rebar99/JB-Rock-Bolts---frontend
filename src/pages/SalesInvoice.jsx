import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/StatusBadge";
import { inr, fmtDate, fmtDateTime, round2 } from "@/lib/format";
import { getCurrentUser } from "@/lib/currentUser";
import { useConstants } from "@/lib/constants";
import { useAuth } from "@/context/AuthContext";
import {
    fetchPurchaseOrders, fetchSales, fetchSale, createSale, updateSale,
    deleteSale as deleteSaleApi, bulkDeleteSales, addSaleActivity, addSaleDispatch, openInvoiceDocument, downloadInvoiceDocument,
    uploadInvoiceFile, exportSales, importSales, fetchCompanyAddresses, resolveFileUrl,
    fetchCreditNotesBySale, fetchCreditNotes,
} from "@/lib/api";
import { toast } from "sonner";
import { CreditNoteView, CreditNoteForm } from "./CreditNotes";
import { Plus, Truck, Clock, CreditCard, Eye, Package, User, Trash2, Search, Download, UploadCloud, FileText, X, Pencil, Receipt, CheckCircle, Printer, FileDown, Upload, ChevronDown, ChevronUp } from "lucide-react";

const PAYMENT_STATUS = ["Pending", "Paid"];


const parseInvoiceStr = (fullStr, defaultSuffix, prefix) => {
    if (!fullStr) return { num: "", suffix: defaultSuffix };
    let rest = fullStr;
    if (rest.startsWith(prefix)) rest = rest.substring(prefix.length);
    const slashIdx = rest.indexOf("/");
    if (slashIdx !== -1) return { num: rest.substring(0, slashIdx), suffix: rest.substring(slashIdx) };
    return { num: rest, suffix: defaultSuffix };
};
const buildInvoiceStr = (num, suffix, prefix) => {
    if (!num) return "";
    return prefix + num + suffix;
};
const InvoiceInput = ({ value, onChange, prefix, suffix, setSuffix, isAdmin, storageKey }) => (
    <div className="flex items-center">
        <span className="px-3 py-2 h-9 bg-muted border border-r-0 border-border rounded-l-md text-sm text-muted-foreground whitespace-nowrap">
            {prefix}
        </span>
        <Input 
            className="h-9 rounded-none border-x-0 focus-visible:ring-0" 
            placeholder="No."
            value={value} 
            onChange={(e) => onChange(e.target.value)}
        />
        <Input 
            className="h-9 w-24 rounded-l-none focus-visible:ring-0 text-center px-1 disabled:opacity-75 disabled:cursor-not-allowed"
            value={suffix}
            onChange={(e) => {
                setSuffix(e.target.value);
                localStorage.setItem(storageKey, e.target.value);
            }}
            disabled={!isAdmin}
        />
    </div>
);

const SalesInvoice = () => {
    const qc = useQueryClient();
    const { user, isReadOnly } = useAuth();
    const isAdmin = !!user?.is_admin;
    const { uom_options } = useConstants();

    const { data: orders = [] } = useQuery({
        queryKey: ["purchase-orders"],
        queryFn: () => fetchPurchaseOrders(),
    });
    const [creditNoteTargetSale, setCreditNoteTargetSale] = useState(null);

    const { data: sales = [], isLoading } = useQuery({
        queryKey: ["sales"],
        queryFn: () => fetchSales(),
    });

    const { data: creditNotes = [] } = useQuery({
        queryKey: ["credit-notes"],
        queryFn: () => fetchCreditNotes(),
    });

    const creditedSalesMap = useMemo(() => {
        const byId = new Map();
        const byInv = new Map();
        (creditNotes || []).forEach((cn) => {
            if (!cn || cn.is_deleted || cn.status === "Cancelled") return;
            if (cn.sale_type && cn.sale_type.toUpperCase() === "WO") return;

            if (cn.sale_id) {
                const idKey = Number(cn.sale_id);
                const list = byId.get(idKey) || [];
                list.push(cn);
                byId.set(idKey, list);
            }
            if (cn.invoice_number && cn.invoice_number.trim()) {
                const invKey = cn.invoice_number.trim().toLowerCase();
                const list = byInv.get(invKey) || [];
                list.push(cn);
                byInv.set(invKey, list);
            }
        });
        return { byId, byInv };
    }, [creditNotes]);

    const getMatchingCreditNotes = (saleItem) => {
        if (!saleItem) return [];
        const fromId = creditedSalesMap.byId.get(Number(saleItem.id)) || [];
        const fromInv = (saleItem.invoice_number && saleItem.invoice_number.trim())
            ? (creditedSalesMap.byInv.get(saleItem.invoice_number.trim().toLowerCase()) || [])
            : [];
        if (fromId.length === 0) return fromInv;
        if (fromInv.length === 0) return fromId;
        const combined = [...fromId];
        fromInv.forEach((cn) => {
            if (!combined.some((c) => c.id === cn.id)) {
                combined.push(cn);
            }
        });
        return combined;
    };

    const invalidateSales = () => {
        qc.invalidateQueries({ queryKey: ["sales"] });
        qc.invalidateQueries({ queryKey: ["purchase-orders"] });
        qc.invalidateQueries({ queryKey: ["credit-notes"] });
        qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
        // Sales Report (and its footer totals) reads from ["report", ...] —
        // it must refetch whenever a sale is added/edited/deleted so the
        // displayed totals never go stale.
        qc.invalidateQueries({ queryKey: ["report"] });
        qc.invalidateQueries({ queryKey: ["fulfillmentReport"] });
        qc.invalidateQueries({ queryKey: ["pendingPOsReport"] });
        // PO Fulfillment Summary (Reports page drill-down) reads dispatch
        // history for a specific PO — it must also refetch whenever a sale
        // is added/edited/deleted, otherwise its 30s staleTime cache can
        // keep showing a deleted sale's dispatch history as if it still
        // existed. No poId here, so invalidate the whole key prefix — this
        // matches every ["po-fulfillment-summary", <anyPoId>] entry.
        qc.invalidateQueries({ queryKey: ["po-fulfillment-summary"] });
    };

    const createMutation = useMutation({ mutationFn: createSale, onSuccess: invalidateSales });
    const updateMutation = useMutation({ mutationFn: ({ id, body }) => updateSale(id, body), onSuccess: invalidateSales });
    const deleteMutation = useMutation({
        mutationFn: (id) => deleteSaleApi(id, getCurrentUser()),
        onSuccess: () => {
            invalidateSales();
            toast.success("Sale record deleted successfully");
        },
        onError: (err) => {
            toast.error(err.message || "Failed to delete sale record");
        }
    });
    const bulkDeleteMutation = useMutation({
        mutationFn: (ids) => bulkDeleteSales(ids, getCurrentUser()),
        onSuccess: (result) => {
            invalidateSales();
            setSelectedIds(new Set());
            if (result.errors?.length) {
                toast.warning(`Deleted ${result.deleted.length} sale(s), ${result.errors.length} failed`);
            } else {
                toast.success(`Deleted ${result.deleted.length} sale(s)`);
            }
        },
        onError: (err) => {
            toast.error(err.message || "Bulk delete failed");
        }
    });
    const activityMutation = useMutation({ mutationFn: ({ id, body }) => addSaleActivity(id, body), onSuccess: () => qc.invalidateQueries({ queryKey: ["sales"] }) });

    // Expand/collapse product list per sale card
    const [expandedSales, setExpandedSales] = useState(new Set());
    const toggleExpanded = (id) => setExpandedSales(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    // Add Sale dialog
    const [addOpen, setAddOpen] = useState(false);
    const [selectedClientForAdd, setSelectedClientForAdd] = useState("");
    const [selectedPO, setSelectedPO] = useState("");
    const [poData, setPoData] = useState(null);
    const [selectedLineItemId, setSelectedLineItemId] = useState("");
    const [manualItem, setManualItem] = useState("");
    const [manualUnitPrice, setManualUnitPrice] = useState("");
    const [manualGstRate, setManualGstRate] = useState("18");
    const [manualFreight, setManualFreight] = useState("");
    const [manualFreightGstType, setManualFreightGstType] = useState("Without GST");
    const [manualDiscountingCharges, setManualDiscountingCharges] = useState("");
    const [manualDiscountingGstType, setManualDiscountingGstType] = useState("Without GST");
    const [dispatchQty, setDispatchQty] = useState("");
    const [manualUom, setManualUom] = useState("Nos");
    const [paymentStatus, setPaymentStatus] = useState("Pending");
    const [paymentNote, setPaymentNote] = useState("");
    const [invoiceUrl, setInvoiceUrl] = useState("");
    const [eWayBillUrl, setEWayBillUrl] = useState("");
    const [dispatchFrom, setDispatchFrom] = useState("");

    const { data: companyAddresses = [] } = useQuery({
        queryKey: ["companyAddresses"],
        queryFn: fetchCompanyAddresses
    });

    useEffect(() => {
        if (!dispatchFrom && companyAddresses.length > 0) {
            const defAddr = companyAddresses.find(a => a.is_default);
            if (defAddr) setDispatchFrom(defAddr.address_text);
        }
    }, [dispatchFrom, companyAddresses]);
    const [shipTo, setShipTo] = useState("");
    const [billTo, setBillTo] = useState("");
    const [manualInvoiceNumber, setManualInvoiceNumber] = useState("");
    const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [invoiceSuffix, setInvoiceSuffix] = useState(() => localStorage.getItem("salesInvoiceSuffix") || "/26-27");
    const [dispatchedThrough, setDispatchedThrough] = useState("");
    const [eWayBillNo, setEWayBillNo] = useState("");
    const [buyersOrderNo, setBuyersOrderNo] = useState("");
    const [paymentTerms, setPaymentTerms] = useState("");
    const [hsnCode, setHsnCode] = useState("");
    const [uploadingSaleId, setUploadingSaleId] = useState(null);
    const [dispatchItems, setDispatchItems] = useState([]); // List of items for current dispatch
    const [manualTotalGstRate, setManualTotalGstRate] = useState(""); // Manual override for total GST %
    const [dispatchOpen, setDispatchOpen] = useState(false);
    const [dispatchTarget, setDispatchTarget] = useState(null);
    const [viewSale, setViewSale] = useState(null);
    const [viewCreditNotesModal, setViewCreditNotesModal] = useState(null);
    const [selectedCNIndex, setSelectedCNIndex] = useState(0);
    const [itemToDelete, setItemToDelete] = useState(null);
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [editOpen, setEditOpen] = useState(false);
    const [editingSale, setEditingSale] = useState(null);
    const [editInvoiceNumber, setEditInvoiceNumber] = useState("");
    const [editInvoiceDate, setEditInvoiceDate] = useState("");
    const [editInvoiceSuffix, setEditInvoiceSuffix] = useState("");
    const [editDispatchedThrough, setEditDispatchedThrough] = useState("");
    const [editEWayBillNo, setEditEWayBillNo] = useState("");
    const [editBuyersOrderNo, setEditBuyersOrderNo] = useState("");
    const [editDispatchFrom, setEditDispatchFrom] = useState("");
    const [editShipTo, setEditShipTo] = useState("");
    const [editBillTo, setEditBillTo] = useState("");
    const [editPaymentTerms, setEditPaymentTerms] = useState("");
    const [editPaymentNote, setEditPaymentNote] = useState("");
    const [editInvoiceUrl, setEditInvoiceUrl] = useState("");
    const [editEWayBillUrl, setEditEWayBillUrl] = useState("");
    const [editPaymentStatus, setEditPaymentStatus] = useState("Pending");
    const [editManualFreight, setEditManualFreight] = useState("");
    const [editManualFreightGstType, setEditManualFreightGstType] = useState("Without GST");
    const [editManualDiscountingCharges, setEditManualDiscountingCharges] = useState("");
    const [editManualDiscountingGstType, setEditManualDiscountingGstType] = useState("Without GST");
    const [editManualTotalGstRate, setEditManualTotalGstRate] = useState("");
    const [editHsnCode, setEditHsnCode] = useState("");

    // Mark Delivered dialog
    const [markDeliveredOpen, setMarkDeliveredOpen] = useState(false);
    const [markDeliveredTarget, setMarkDeliveredTarget] = useState(null);
    const [deliveryChallanUrl, setDeliveryChallanUrl] = useState("");

    // Dynamic E-Way Bill requirement logic (Mandatory for invoice amount >= ₹50,000)
    const addGrandTotal = useMemo(() => {
        const subtotal = dispatchItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0);
        let gst_amount = dispatchItems.reduce((acc, i) => acc + (Number(i.gst_amount) || 0), 0);
        if (manualTotalGstRate !== "") {
            gst_amount = Math.round(subtotal * (Number(manualTotalGstRate) / 100));
        }
        const freight = Number(manualFreight) || 0;
        const discounting = Number(manualDiscountingCharges) || 0;
        let applicableFreightGstRate = 18;
        if (manualTotalGstRate !== "") {
            applicableFreightGstRate = Number(manualTotalGstRate) || 18;
        } else if (dispatchItems.length > 0) {
            const itemWithGst = dispatchItems.find(it => (Number(it.gst_rate) || 0) > 0);
            applicableFreightGstRate = itemWithGst ? Number(itemWithGst.gst_rate) : 18;
        }
        const isFreightWithGst = (manualFreightGstType || "Without GST") === "With GST";
        const freightGst = isFreightWithGst ? Math.round(freight * (applicableFreightGstRate / 100)) : 0;
        const isDiscountingWithGst = (manualDiscountingGstType || "Without GST") === "With GST";
        const discountingGst = isDiscountingWithGst ? Math.round(discounting * (applicableFreightGstRate / 100)) : 0;
        return subtotal + gst_amount + freightGst + discountingGst + freight + discounting;
    }, [dispatchItems, manualFreight, manualFreightGstType, manualDiscountingCharges, manualDiscountingGstType, manualTotalGstRate]);

    const isAddEWayRequired = addGrandTotal >= 50000;

    const dispatchGrandTotal = useMemo(() => {
        if (dispatchTarget) {
            const allItems = [...(dispatchTarget.items || []), ...dispatchItems];
            const subtotal = allItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0);
            let gst_amount = allItems.reduce((acc, i) => acc + (Number(i.gst_amount) || 0), 0);
            if (manualTotalGstRate !== "") {
                gst_amount = Math.round(subtotal * (Number(manualTotalGstRate) / 100));
            }
            const freight = Number(dispatchTarget.freight) || 0;
            return subtotal + gst_amount + freight;
        } else {
            const subtotal = dispatchItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0);
            let gst_amount = dispatchItems.reduce((acc, i) => acc + (Number(i.gst_amount) || 0), 0);
            if (manualTotalGstRate !== "") {
                gst_amount = Math.round(subtotal * (Number(manualTotalGstRate) / 100));
            }
            return subtotal + gst_amount;
        }
    }, [dispatchTarget, dispatchItems, manualTotalGstRate]);

    const isDispatchEWayRequired = dispatchGrandTotal >= 50000;

    // Export / Import
    const [salesImportOpen, setSalesImportOpen] = useState(false);
    const [salesImportFile, setSalesImportFile] = useState(null);
    const [salesImportConflict, setSalesImportConflict] = useState("skip");
    const [salesImporting, setSalesImporting] = useState(false);
    const [salesImportResult, setSalesImportResult] = useState(null);
    const salesImportRef = useRef(null);

    const handleSalesExport = async () => {
        const tid = toast.loading("Preparing Excel export…");
        try {
            await exportSales();
            toast.success("Sales exported", { id: tid });
        } catch (err) {
            toast.error("Export failed: " + err.message, { id: tid });
        }
    };

    const handleSalesImport = async () => {
        if (!salesImportFile) return toast.error("Please select an Excel (.xlsx) or CSV file");
        setSalesImporting(true);
        const tid = toast.loading("Importing…");
        try {
            const result = await importSales(salesImportFile, salesImportConflict, getCurrentUser());
            setSalesImportResult(result);
            toast.success(
                `Import done — Created: ${result.created}, Updated: ${result.updated}, Skipped: ${result.skipped}`,
                { id: tid, duration: 6000 }
            );
            invalidateSales();
        } catch (err) {
            toast.error("Import failed: " + err.message, { id: tid });
        } finally {
            setSalesImporting(false);
        }
    };

    const pendingOnPO = (po) => {
        if (!po) return 0;
        return parseFloat(Math.max(0, (Number(po.total_quantity) || 0) - (Number(po.delivered_quantity) || 0)).toFixed(10));
    };

    const getRealTimePending = (lineItemId) => {
        if (!poData) return 0;
        let basePending = 0;
        if (lineItemId === "default" || !lineItemId) {
            basePending = pendingOnPO(poData);
        } else {
            const li = poData.line_items?.find(x => x.id.toString() === lineItemId.toString());
            basePending = li ? Math.max(0, parseFloat((li.quantity - li.delivered_quantity).toFixed(10))) : 0;
        }
        const alreadyStaged = dispatchItems
            .filter(item => {
                if (lineItemId === "default" || !lineItemId) return item.line_item_id === null;
                return item.line_item_id?.toString() === lineItemId.toString();
            })
            .reduce((acc, item) => acc + item.quantity, 0);
        return parseFloat(Math.max(0, basePending - alreadyStaged).toFixed(10));
    };

    const calcAmounts = (po, qty) => {
        const unitPrice = Number(po.unit_price) || 0;
        const freight = Number(po.freight) || 0;
        const gstRate = parseFloat((po.gst || "0").toString().replace("%", "")) || 0;
        const subtotal = unitPrice * qty;
        const gstAmount = Math.round(subtotal * gstRate / 100);
        return { unitPrice, freight, gstRate, gstAmount, subtotal, grandTotal: subtotal + gstAmount + freight };
    };

    const applyManualTotalGstRate = (items, subtotal) => {
        const gst_amount = Math.round(subtotal * (Number(manualTotalGstRate) / 100));
        const currentSum = items.reduce((acc, item) => acc + (Number(item.gst_amount) || 0), 0);
        const diff = gst_amount - currentSum;
        if (diff !== 0 && items.length > 0) {
            const lastIdx = items.length - 1;
            items[lastIdx].gst_amount = (Number(items[lastIdx].gst_amount) || 0) + diff;
            items[lastIdx].total_amount = (Number(items[lastIdx].subtotal) || 0) + items[lastIdx].gst_amount;
        }
        return gst_amount;
    };

    useEffect(() => {
        if (selectedPO && orders) {
            const po = orders.find((o) => o.po_number === selectedPO);
            if (po) {
                setPoData(po);
            }
        }
    }, [orders, selectedPO]);

    const handlePOChange = (poNumber) => {
        setSelectedPO(poNumber);
        const po = orders.find((o) => o.po_number === poNumber);
        setPoData(po || null);
        setDispatchQty("");
        setManualUom("Nos");
        setSelectedLineItemId("");

        const firstItem = po?.line_items?.[0];
        if (po?.line_items?.length > 0) {
            if (po.line_items.length === 1 && firstItem) {
                setSelectedLineItemId(firstItem.id.toString());
                setManualItem(firstItem.item);
                setManualUnitPrice(Number(firstItem.unit_price).toFixed(2));
            } else {
                setSelectedLineItemId("");
                setManualItem("");
                setManualUnitPrice("");
            }
        } else {
            setSelectedLineItemId("default");
            setManualItem(po?.item || "");
            setManualUnitPrice(po?.unit_price ? Number(po.unit_price).toFixed(2) : "");
            setManualUom(po?.uom || "Nos");
        }

        let parsedGst = 18;
        if (po?.gst?.toString().startsWith("₹")) {
            parsedGst = 0; // Fixed amount, so % is 0
        } else {
            const gstVal = parseFloat((po?.gst ?? "18").toString().replace("%", ""));
            parsedGst = isNaN(gstVal) ? 18 : gstVal;
        }
        setManualGstRate(parsedGst);
        setManualFreight(po?.freight?.toString() || "0");
        setManualFreightGstType(po?.freight_gst_type || "Without GST");
        setManualDiscountingCharges("0");
        setManualDiscountingGstType("Without GST");

        setPaymentStatus("Pending");
        setPaymentNote("");
        setInvoiceUrl("");
        setEWayBillUrl("");
        setShipTo(po?.ship_to || po?.location || "");
        setBillTo(po?.bill_to || "");
        setManualInvoiceNumber("");
        setInvoiceDate(new Date().toISOString().split('T')[0]);
        setDispatchedThrough("");
        setEWayBillNo("");
        setBuyersOrderNo("");
        setPaymentTerms(po?.payment_terms || "");
        setHsnCode("");
    };

    const handleItemChange = (liId) => {
        setSelectedLineItemId(liId);
        const li = poData?.line_items?.find(x => x.id.toString() === liId);
        if (li) {
            setManualItem(li.item);
            setManualUnitPrice(Number(li.unit_price).toFixed(2));
            setManualUom(li.uom || "Nos");
            
            let parsedGst = 18;
            if (li?.gst?.toString().startsWith("₹")) {
                parsedGst = 0;
            } else {
                const gstVal = parseFloat((li?.gst ?? "18").toString().replace("%", ""));
                parsedGst = isNaN(gstVal) ? 18 : gstVal;
            }
            setManualGstRate(parsedGst);
        }
    };

    const handleRemoveFile = (type, urlToRemove) => {
        if (type === "invoice") {
            const current = invoiceUrl ? invoiceUrl.split(";") : [];
            setInvoiceUrl(current.filter(u => u !== urlToRemove).join(";"));
        } else if (type === "eway") {
            const current = eWayBillUrl ? eWayBillUrl.split(";") : [];
            setEWayBillUrl(current.filter(u => u !== urlToRemove).join(";"));
        } else if (type === "edit-invoice") {
            const current = editInvoiceUrl ? editInvoiceUrl.split(";") : [];
            setEditInvoiceUrl(current.filter(u => u !== urlToRemove).join(";"));
        } else if (type === "edit-eway") {
            const current = editEWayBillUrl ? editEWayBillUrl.split(";") : [];
            setEditEWayBillUrl(current.filter(u => u !== urlToRemove).join(";"));
        } else if (type === "challan") {
            const current = deliveryChallanUrl ? deliveryChallanUrl.split(";") : [];
            setDeliveryChallanUrl(current.filter(u => u !== urlToRemove).join(";"));
        }
    };

    const FileItem = ({ url, onRemove, type }) => {
        const fileName = url.split("/").pop();
        const ext = fileName.split(".").pop().toLowerCase();
        const isPdf = ext === "pdf";
        const fullUrl = resolveFileUrl(url);

        const handlePrint = () => {
            const win = window.open(fullUrl, "_blank");
            if (win) {
                if (!isPdf) {
                    win.onload = () => {
                        win.print();
                    };
                } else {
                    win.focus();
                }
            }
        };

        return (
            <div className="flex items-center justify-between bg-muted/40 hover:bg-muted/60 transition-colors px-3 py-2 rounded-lg text-xs border border-border/50 group">
                <div className="flex items-center gap-2 overflow-hidden mr-2">
                    {isPdf ? (
                        <FileText className="h-4 w-4 text-red-500 shrink-0" />
                    ) : (
                        <Eye className="h-4 w-4 text-blue-500 shrink-0" />
                    )}
                    <span className="truncate font-medium text-foreground/80">{fileName}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 hover:bg-primary/10 text-primary" onClick={() => window.open(fullUrl, "_blank")}>
                                <Eye className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>View Document</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 hover:bg-amber-100 text-amber-600" onClick={handlePrint}>
                                <Printer className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>Print Document</TooltipContent>
                    </Tooltip>

                    {onRemove && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={onRemove}>
                                    <X className="h-3.5 w-3.5" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Remove File</TooltipContent>
                        </Tooltip>
                    )}
                </div>
            </div>
        );
    };

    const FilePopover = ({ urls, icon: Icon, label, saleId, onUploadClick, onDelete }) => {
        if (!urls) {
            return (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <button
                            onClick={onUploadClick}
                            className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition-colors text-red-500 bg-red-50"
                        >
                            <UploadCloud className="h-4 w-4" />
                        </button>
                    </TooltipTrigger>
                    <TooltipContent><p>Upload {label}</p></TooltipContent>
                </Tooltip>
            );
        }

        const urlList = urls.split(";").filter(Boolean);

        return (
            <Popover>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <PopoverTrigger asChild>
                            <button className={`inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition-colors relative text-green-500 bg-green-50`}>
                                <Icon className="h-4 w-4" />
                                {urlList.length > 1 && (
                                    <span className={`absolute -top-1 -right-1 text-white text-[8px] font-bold h-3.5 w-3.5 rounded-full flex items-center justify-center shadow-sm border border-white bg-green-600`}>
                                        {urlList.length}
                                    </span>
                                )}
                            </button>
                        </PopoverTrigger>
                    </TooltipTrigger>
                    <TooltipContent><p>View {label} ({urlList.length})</p></TooltipContent>
                </Tooltip>
                <PopoverContent className="w-72 p-2 shadow-2xl border-border bg-card" align="end">
                    <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase text-muted-foreground px-2 py-1 border-b border-border/50 mb-1 flex justify-between items-center">
                            <span>{label} Files</span>
                            <span className="bg-muted px-1.5 py-0.5 rounded text-[10px] font-medium">{urlList.length}</span>
                        </div>
                        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                            {urlList.map((url, i) => (
                                <div key={i} className="flex items-center gap-1">
                                    <div className="flex-1 min-w-0">
                                        <FileItem url={url} />
                                    </div>
                                    {onDelete && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    onClick={() => onDelete(saleId, url)}
                                                    className="shrink-0 inline-flex items-center justify-center h-7 w-7 rounded hover:bg-destructive/10 text-destructive transition-colors"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>Delete this file</p></TooltipContent>
                                        </Tooltip>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </PopoverContent>
            </Popover>
        );
    };

    const handleInvoiceUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;
        const oversized = files.find(f => f.size > 1 * 1024 * 1024);
        if (oversized) {
            toast.error(`"${oversized.name}" is too large! Maximum allowed size is 1 MB per file.`);
            e.target.value = "";
            return;
        }
        const tid = toast.loading(`Uploading ${files.length} invoice(s)...`);
        try {
            const urls = [];
            for (const file of files) {
                const data = await uploadInvoiceFile(file);
                urls.push(data.file_url);
            }
            const current = invoiceUrl ? invoiceUrl.split(";") : [];
            setInvoiceUrl([...current, ...urls].join(";"));
            toast.success("Invoices uploaded", { id: tid });
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleEWayBillUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;
        const oversized = files.find(f => f.size > 1 * 1024 * 1024);
        if (oversized) {
            toast.error(`"${oversized.name}" is too large! Maximum allowed size is 1 MB per file.`);
            e.target.value = "";
            return;
        }
        const tid = toast.loading(`Uploading ${files.length} e-way bill(s)...`);
        try {
            const urls = [];
            for (const file of files) {
                const data = await uploadInvoiceFile(file);
                urls.push(data.file_url);
            }
            const current = eWayBillUrl ? eWayBillUrl.split(";") : [];
            setEWayBillUrl([...current, ...urls].join(";"));
            toast.success("e-Way bills uploaded", { id: tid });
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleDirectInvoiceUpload = async (e, saleId) => {
        const file = e.target.files[0];
        if (!file || !saleId) return;
        if (file.size > 1 * 1024 * 1024) {
            toast.error("File too large! Maximum allowed size is 1 MB. Please upload a smaller file.");
            e.target.value = "";
            return;
        }
        const tid = toast.loading("Uploading invoice...");
        try {
            const data = await uploadInvoiceFile(file);
            await updateMutation.mutateAsync({
                id: saleId,
                body: { invoice_url: data.file_url, updated_by: getCurrentUser() }
            });
            toast.success("Invoice updated", { id: tid });
            setUploadingSaleId(null);
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleDeleteInvoice = async (saleId) => {
        if (!window.confirm("Are you sure you want to delete this invoice? You can then upload a new one.")) return;
        const tid = toast.loading("Removing invoice...");
        try {
            await updateMutation.mutateAsync({
                id: saleId,
                body: { invoice_url: null, updated_by: getCurrentUser() }
            });
            await activityMutation.mutateAsync({
                id: saleId,
                body: { action: "Invoice Deleted", note: "Uploaded invoice document was removed", by: getCurrentUser() },
            });
            toast.success("Invoice removed", { id: tid });
        } catch (err) {
            toast.error("Failed to remove invoice: " + err.message, { id: tid });
        }
    };

    const handleDeleteChallan = async (saleId, urlToRemove) => {
        if (!window.confirm("Are you sure you want to delete this challan file?")) return;
        const tid = toast.loading("Removing challan...");
        try {
            const sale = sales?.find(s => s.id === saleId);
            const existing = sale?.delivery_challan_url ? sale.delivery_challan_url.split(";").filter(Boolean) : [];
            const updated = existing.filter(u => u !== urlToRemove);
            await updateMutation.mutateAsync({
                id: saleId,
                body: { delivery_challan_url: updated.length > 0 ? updated.join(";") : null, updated_by: getCurrentUser() }
            });
            await activityMutation.mutateAsync({
                id: saleId,
                body: { action: "Challan Deleted", note: "Delivery challan document was removed", by: getCurrentUser() },
            });
            toast.success("Challan removed", { id: tid });
        } catch (err) {
            toast.error("Failed to remove challan: " + err.message, { id: tid });
        }
    };


    const addItemToDispatch = () => {
        if (!manualItem || !dispatchQty || Number(dispatchQty) <= 0 || !manualUom) {
            toast.error("Please select an item, enter valid quantity and UOM");
            return;
        }

        const calc = calcAmounts({
            unit_price: manualUnitPrice,
            gst: manualGstRate,
            freight: 0 // Freight is handled at dispatch level
        }, Number(dispatchQty));

        const pending = getRealTimePending(selectedLineItemId);
        if (Number(dispatchQty) > pending) {
            toast.error(`Only ${pending} remaining for this item in this dispatch`);
            return;
        }

        const li = poData.line_items?.find(x => x.id.toString() === selectedLineItemId);

        const newItem = {
            line_item_id: selectedLineItemId === "default" ? null : Number(selectedLineItemId),
            item: manualItem,
            uom: manualUom,
            quantity: Number(dispatchQty),
            po_pending: pending - Number(dispatchQty), // The NEW pending after this add
            unit_price: Number(manualUnitPrice),
            gst_rate: Number(manualGstRate),
            subtotal: calc.subtotal,
            gst_amount: calc.gstAmount,
            total_amount: calc.grandTotal
        };

        setDispatchItems([...dispatchItems, newItem]);

        // Reset item fields but keep common ones
        setManualItem("");
        setDispatchQty("");
        setSelectedLineItemId("");
        setManualUnitPrice("");
        setManualGstRate("18");
    };

    const removeItemFromDispatch = (index) => {
        setDispatchItems(dispatchItems.filter((_, i) => i !== index));
    };

    const handleAddSale = async () => {
        if (!poData) { toast.error("Select a PO first"); return; }
        if (dispatchItems.length === 0) { toast.error("Add at least one item"); return; }
        if (invoiceDate && new Date(invoiceDate) < new Date("2026-04-01")) {
            toast.error("Invoice Date cannot be before 1 April 2026.");
            return;
        }

        const invNum = buildInvoiceStr(manualInvoiceNumber, invoiceSuffix, "Jbengg-");
        if (!manualInvoiceNumber || !manualInvoiceNumber.trim() || !invNum) {
            toast.error("Invoice Number is mandatory. Please enter Invoice Number.");
            return;
        }

        const subtotal = dispatchItems.reduce((acc, item) => acc + item.subtotal, 0);
        let gst_amount = dispatchItems.reduce((acc, item) => acc + item.gst_amount, 0);

        if (manualTotalGstRate !== "") {
            gst_amount = applyManualTotalGstRate(dispatchItems, subtotal);
        }

        const freight = Number(manualFreight) || 0;
        let applicableFreightGstRate = 18;
        if (manualTotalGstRate !== "") {
            applicableFreightGstRate = Number(manualTotalGstRate) || 18;
        } else if (dispatchItems.length > 0) {
            const itemWithGst = dispatchItems.find(it => (Number(it.gst_rate) || 0) > 0);
            applicableFreightGstRate = itemWithGst ? Number(itemWithGst.gst_rate) : 18;
        }
        const discounting = Number(manualDiscountingCharges) || 0;
        const isFreightWithGst = (manualFreightGstType || "Without GST") === "With GST";
        const freightGst = isFreightWithGst ? Math.round(freight * (applicableFreightGstRate / 100)) : 0;
        const isDiscountingWithGst = (manualDiscountingGstType || "Without GST") === "With GST";
        const discountingGst = isDiscountingWithGst ? Math.round(discounting * (applicableFreightGstRate / 100)) : 0;
        const total_gst = gst_amount + freightGst + discountingGst;
        const grand_total = subtotal + total_gst + freight + discounting;

        // Mandatory E-Way Bill Validation for invoice value ₹50,000 or above
        if (grand_total >= 50000) {
            const hasEWay = (eWayBillNo && eWayBillNo.trim()) || (eWayBillUrl && eWayBillUrl.trim());
            if (!hasEWay) {
                toast.error("E-Way Bill is mandatory for invoice amount ₹50,000 or above. Please enter E-Way Bill No. or upload E-Way Bill document.");
                return;
            }
        }

        try {
            await createMutation.mutateAsync({
                po_id: poData.id,
                po_number: poData.po_number,
                client_name: poData.client_name,
                project: poData.project,
                items: dispatchItems,
                subtotal,
                gst_amount: total_gst,
                freight,
                freight_gst_type: manualFreightGstType || "Without GST",
                discounting_charges: discounting,
                discounting_gst_type: manualDiscountingGstType || "Without GST",
                grand_total,
                payment_status: paymentStatus,
                payment_note: paymentNote || null,
                invoice_url: invoiceUrl || null,
                e_way_bill_url: grand_total >= 50000 ? (eWayBillUrl || null) : null,
                invoice_number: buildInvoiceStr(manualInvoiceNumber, invoiceSuffix, "Jbengg-") || null,
                invoice_date: invoiceDate || null,
                dispatch_from: dispatchFrom || null,
                ship_to: shipTo || null,
                bill_to: billTo || null,
                dispatched_through: dispatchedThrough || null,
                e_way_bill_no: grand_total >= 50000 ? (eWayBillNo || null) : null,
                buyers_order_no: buyersOrderNo || null,
                payment_terms: paymentTerms || null,
                hsn_code: hsnCode || null,
                created_by: getCurrentUser(),
            });
            toast.success("Sales Invoice created");
            setAddOpen(false);
            setSelectedClientForAdd("");
            setSelectedPO("");
            setPoData(null);
            setDispatchItems([]);
        } catch (e) {
            toast.error(e.message);
        }
    };

    const openDispatch = (sale) => { 
        handlePOChange(sale.po_number); 
        setDispatchTarget(sale);
        setDispatchItems([]);
        setDispatchOpen(true); 
    };

    const handleQuickDispatch = async () => {
        if (!poData) { toast.error("Select a PO first"); return; }
        if (dispatchItems.length === 0) { toast.error("Add at least one item"); return; }

        if (dispatchTarget) {
            // UPDATE EXISTING SALE — always start from the sale's items as
            // they exist on the server right now, not the possibly-stale
            // `dispatchTarget` snapshot from whenever this dialog's list was
            // last rendered. Two "Dispatch More" actions done back-to-back
            // (or after items changed elsewhere) would otherwise both build
            // off the same outdated item list, silently dropping whichever
            // dispatch's items didn't make it into the last save.
            const freshSale = await fetchSale(dispatchTarget.id);
            const combinedItems = [
                ...(freshSale.items || []),
                ...dispatchItems.map(it => ({
                    line_item_id: it.line_item_id,
                    item: it.item,
                    uom: it.uom,
                    quantity: it.quantity,
                    unit_price: it.unit_price,
                    gst_rate: it.gst_rate,
                    subtotal: it.subtotal,
                    gst_amount: it.gst_amount,
                    total_amount: it.total_amount
                }))
            ];

            // Recalculate totals for perfect consistency
            const subtotal = combinedItems.reduce((acc, item) => acc + (Number(item.subtotal) || 0), 0);
            let gst_amount = combinedItems.reduce((acc, item) => acc + (Number(item.gst_amount) || 0), 0);

            if (manualTotalGstRate !== "") {
                gst_amount = applyManualTotalGstRate(combinedItems, subtotal);
            }

            const freight = Number(freshSale.freight) || 0;
            const grand_total = subtotal + gst_amount + freight;

            // Mandatory E-Way Bill Validation for invoice value ₹50,000 or above
            if (grand_total >= 50000) {
                const hasEWay = (eWayBillNo && eWayBillNo.trim()) || (combinedEWayUrl && combinedEWayUrl.trim()) || (freshSale.e_way_bill_no && freshSale.e_way_bill_no.trim());
                if (!hasEWay) {
                    toast.error("E-Way Bill is mandatory for invoice amount ₹50,000 or above. Please enter E-Way Bill No. or upload E-Way Bill document.");
                    return;
                }
            }

            // Newly uploaded files from this dispatch session are appended
            // onto whatever was already on the sale — a "Dispatch More"
            // action shouldn't wipe out invoice/e-way documents uploaded
            // during an earlier dispatch on the same sale.
            const existingInvoiceUrls = freshSale.invoice_url ? freshSale.invoice_url.split(";") : [];
            const newInvoiceUrls = invoiceUrl ? invoiceUrl.split(";") : [];
            const combinedInvoiceUrl = [...existingInvoiceUrls, ...newInvoiceUrls].filter(Boolean).join(";") || null;

            const existingEWayUrls = freshSale.e_way_bill_url ? freshSale.e_way_bill_url.split(";") : [];
            const newEWayUrls = eWayBillUrl ? eWayBillUrl.split(";") : [];
            const combinedEWayUrl = [...existingEWayUrls, ...newEWayUrls].filter(Boolean).join(";") || null;

            try {
                await updateMutation.mutateAsync({
                    id: dispatchTarget.id,
                    body: {
                        items: combinedItems,
                        subtotal,
                        gst_amount,
                        grand_total,
                        invoice_url: combinedInvoiceUrl,
                        e_way_bill_url: combinedEWayUrl,
                        updated_by: getCurrentUser()
                    }
                });

                const itemsList = dispatchItems.map(i => `${i.quantity} ${i.uom} of ${i.item}`).join(", ");
                await activityMutation.mutateAsync({
                    id: dispatchTarget.id,
                    body: {
                        action: "Items Dispatched",
                        note: `Dispatched more items: ${itemsList}`,
                        payment_status: dispatchTarget.payment_status,
                        by: getCurrentUser()
                    },
                });

                // Record this as its own dispatch event (distinct from the
                // invoice's original dispatch) so the PO Fulfillment Summary
                // can list every dispatch separately, each with its own date.
                await addSaleDispatch(dispatchTarget.id, {
                    quantity: dispatchItems.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0),
                    uom: dispatchItems[0]?.uom || "Nos",
                    subtotal: dispatchItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0),
                    gst_amount: dispatchItems.reduce((acc, i) => acc + (Number(i.gst_amount) || 0), 0),
                    amount: dispatchItems.reduce((acc, i) => acc + (Number(i.total_amount) || 0), 0),
                    invoice_number: buildInvoiceStr(manualInvoiceNumber, invoiceSuffix, "Jbengg-") || null,
                    e_way_bill_no: eWayBillNo || null,
                    by: getCurrentUser(),
                    // Per-item breakdown — keeps each item's own qty/uom
                    // separate so a dispatch mixing units (e.g. Meter + Nos)
                    // never gets summed into one misleading total.
                    items: dispatchItems.map((i) => ({
                        item: i.item,
                        uom: i.uom,
                        quantity: Number(i.quantity) || 0,
                        subtotal: Number(i.subtotal) || 0,
                        gst_amount: Number(i.gst_amount) || 0,
                        amount: Number(i.total_amount) || 0,
                    })),
                });

                // The earlier invalidateSales() (from updateMutation, above)
                // already fired and refetched the PO Fulfillment Summary
                // before this dispatch record existed — so it missed this
                // event. Invalidate it again now that the dispatch is
                // actually in the database, or the summary keeps showing the
                // pre-dispatch state until its 30s cache naturally expires.
                qc.invalidateQueries({ queryKey: ["po-fulfillment-summary"] });

                toast.success("Items added to existing dispatch");
                setDispatchOpen(false);
                setSelectedPO("");
                setPoData(null);
                setDispatchItems([]);
                setDispatchTarget(null);
            } catch (e) {
                toast.error(e.message);
            }
        } else {
            // CREATE NEW SALE
            const subtotal = dispatchItems.reduce((acc, item) => acc + item.subtotal, 0);
            const calculatedGstAmt = dispatchItems.reduce((acc, item) => acc + item.gst_amount, 0);

            let gst_amount = calculatedGstAmt;
            if (manualTotalGstRate !== "") {
                gst_amount = applyManualTotalGstRate(dispatchItems, subtotal);
            }

            const grand_total = subtotal + gst_amount;

            const invNum = buildInvoiceStr(manualInvoiceNumber, invoiceSuffix, "Jbengg-");
            if (!manualInvoiceNumber || !manualInvoiceNumber.trim() || !invNum) {
                toast.error("Invoice Number is mandatory. Please enter Invoice Number.");
                return;
            }

            // Mandatory E-Way Bill Validation for invoice value ₹50,000 or above
            if (grand_total >= 50000) {
                const hasEWay = (eWayBillNo && eWayBillNo.trim()) || (eWayBillUrl && eWayBillUrl.trim());
                if (!hasEWay) {
                    toast.error("E-Way Bill is mandatory for invoice amount ₹50,000 or above. Please enter E-Way Bill No. or upload E-Way Bill document.");
                    return;
                }
            }

            try {
                await createMutation.mutateAsync({
                    po_id: poData.id,
                    po_number: poData.po_number,
                    client_name: poData.client_name,
                    project: poData.project,
                    items: dispatchItems,
                    subtotal,
                    gst_amount,
                    freight: 0,
                    grand_total,
                    payment_status: "Pending",
                    payment_note: null,
                    invoice_url: invoiceUrl || null,
                    e_way_bill_url: grand_total >= 50000 ? (eWayBillUrl || null) : null,
                    invoice_number: buildInvoiceStr(manualInvoiceNumber, invoiceSuffix, "Jbengg-") || null,
                    dispatch_from: dispatchFrom || null,
                    ship_to: poData.ship_to || poData.location || null,
                    bill_to: poData.bill_to || null,
                    dispatched_through: null,
                    e_way_bill_no: grand_total >= 50000 ? (eWayBillNo || null) : null,
                    buyers_order_no: null,
                    payment_terms: poData.payment_terms || null,
                    hsn_code: null,
                    created_by: getCurrentUser(),
                });
                toast.success("Quick Dispatch created");
                setDispatchOpen(false);
                setSelectedPO("");
                setPoData(null);
                setDispatchItems([]);
                setDispatchTarget(null);
            } catch (e) {
                toast.error(e.message);
            }
        }
    };

    const handlePaymentUpdate = async (saleId, status) => {
        try {
            await updateMutation.mutateAsync({ id: saleId, body: { payment_status: status, updated_by: getCurrentUser() } });
            await activityMutation.mutateAsync({
                id: saleId,
                body: { action: "Payment Updated", note: `Status changed to ${status}`, payment_status: status, by: getCurrentUser() },
            });
            toast.success(`Payment marked as ${status}`);
        } catch (e) {
            toast.error(e.message);
        }
    };

    const confirmDeleteSale = async () => {
        if (!itemToDelete) return;
        try {
            await deleteMutation.mutateAsync(itemToDelete);
            toast.success("Sale deleted");
        } catch (e) {
            toast.error(e.message);
        }
        setItemToDelete(null);
    };

    const [editItems, setEditItems] = useState([]);
    const [editSubtotal, setEditSubtotal] = useState(0);
    const [editGstAmount, setEditGstAmount] = useState(0);
    const [editGrandTotal, setEditGrandTotal] = useState(0);
    const isEditEWayRequired = editGrandTotal >= 50000;

    const openEditSale = (sale) => {
        setEditingSale(sale);
        const parsed = parseInvoiceStr(sale.invoice_number, localStorage.getItem("salesInvoiceSuffix") || "/26-27", "Jbengg-");
        setEditInvoiceNumber(parsed.num);
        setEditInvoiceDate(sale.invoice_date || "");
        setEditInvoiceSuffix(parsed.suffix);
        setEditEWayBillNo(sale.e_way_bill_no || "");
        setEditBuyersOrderNo(sale.buyers_order_no || "");
        setEditDispatchedThrough(sale.dispatched_through || "");
        setEditDispatchFrom(sale.dispatch_from || "");
        setEditShipTo(sale.ship_to || "");
        setEditBillTo(sale.bill_to || "");
        setEditPaymentTerms(sale.payment_terms || "");
        setEditPaymentNote(sale.payment_note || "");
        setEditPaymentStatus(sale.payment_status);
        setEditInvoiceUrl(sale.invoice_url || "");
        setEditEWayBillUrl(sale.e_way_bill_url || "");
        setEditHsnCode(sale.hsn_code || "");
        setEditManualFreight(round2(sale.freight || 0).toFixed(2));
        setEditManualFreightGstType(sale.freight_gst_type || "Without GST");
        setEditManualDiscountingCharges(round2(sale.discounting_charges || 0).toFixed(2));
        setEditManualDiscountingGstType(sale.discounting_gst_type || "Without GST");
        setEditManualTotalGstRate("");

        // Load and recalculate all items to ensure UI consistency. Rounded to
        // 2 decimal places (paisa), never Math.round() — that rounds to a
        // whole rupee and is exactly what was destroying the GST/Total
        // decimals shown on this screen versus the View screen.
        const items = (sale.items || []).map(it => {
            const q = Number(it.quantity) || 0;
            const p = Number(it.unit_price) || 0;
            const g = Number(it.gst_rate) || 0;
            const sub = round2(q * p);
            const gst = round2(sub * g / 100);
            return {
                ...it,
                subtotal: sub,
                gst_amount: gst,
                total_amount: round2(sub + gst)
            };
        });
        setEditItems(items);
        setEditOpen(true);
    };

    const updateEditItem = (idx, field, val) => {
        const newItems = [...editItems];
        const item = { ...newItems[idx], [field]: val };
        
        // Recalculate this item
        const q = Number(item.quantity) || 0;
        const p = Number(item.unit_price) || 0;
        const g = Number(item.gst_rate) || 0;
        
        item.subtotal = round2(q * p);
        item.gst_amount = round2(item.subtotal * g / 100);
        item.total_amount = round2(item.subtotal + item.gst_amount);
        
        newItems[idx] = item;
        setEditItems(newItems);
    };

    const removeEditItem = (idx) => {
        if (editItems.length <= 1) {
            toast.error("A sale must have at least one item");
            return;
        }
        setEditItems(editItems.filter((_, i) => i !== idx));
    };

    useEffect(() => {
        const sub = round2(editItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0));
        const itemGst = round2(editItems.reduce((acc, i) => acc + (Number(i.gst_amount) || 0), 0));
        const fr = round2(Number(editManualFreight) || 0);

        let finalGst = itemGst;
        if (editManualTotalGstRate !== "") {
            finalGst = round2(sub * (Number(editManualTotalGstRate) / 100));
        }

        let applicableFreightGstRate = 18;
        if (editManualTotalGstRate !== "") {
            applicableFreightGstRate = Number(editManualTotalGstRate) || 18;
        } else if (editItems.length > 0) {
            const itemWithGst = editItems.find(it => (Number(it.gst_rate) || 0) > 0);
            applicableFreightGstRate = itemWithGst ? Number(itemWithGst.gst_rate) : 18;
        }
        const disc = Number(editManualDiscountingCharges) || 0;
        const isFreightWithGst = (editManualFreightGstType || "Without GST") === "With GST";
        const freightGst = isFreightWithGst ? round2(fr * (applicableFreightGstRate / 100)) : 0;
        const isDiscountingWithGst = (editManualDiscountingGstType || "Without GST") === "With GST";
        const discountingGst = isDiscountingWithGst ? round2(disc * (applicableFreightGstRate / 100)) : 0;
        const totalGst = round2(finalGst + freightGst + discountingGst);

        setEditSubtotal(sub);
        setEditGstAmount(totalGst);
        setEditGrandTotal(round2(sub + totalGst + fr + disc));
    }, [editItems, editManualFreight, editManualFreightGstType, editManualDiscountingCharges, editManualDiscountingGstType, editManualTotalGstRate]);

    const handleUpdateSale = async () => {
        if (!editingSale) return;

        const invNum = buildInvoiceStr(editInvoiceNumber, editInvoiceSuffix, "Jbengg-");
        if (!editInvoiceNumber || !editInvoiceNumber.trim() || !invNum) {
            toast.error("Invoice Number is mandatory. Please enter Invoice Number.");
            return;
        }

        // Mandatory E-Way Bill Validation for invoice value ₹50,000 or above
        if (editGrandTotal >= 50000) {
            const hasEWay = (editEWayBillNo && editEWayBillNo.trim()) || (editEWayBillUrl && editEWayBillUrl.trim());
            if (!hasEWay) {
                toast.error("E-Way Bill is mandatory for invoice amount ₹50,000 or above. Please enter E-Way Bill No. or upload E-Way Bill document.");
                return;
            }
        }

        try {
            await updateMutation.mutateAsync({
                id: Number(editingSale.id),
                body: {
                    freight: Number(editManualFreight),
                    freight_gst_type: editManualFreightGstType || "Without GST",
                    discounting_charges: Number(editManualDiscountingCharges) || 0,
                    discounting_gst_type: editManualDiscountingGstType || "Without GST",
                    subtotal: editSubtotal,
                    gst_amount: editGstAmount,
                    grand_total: editGrandTotal,
                    items: (() => {
                        const items = [...editItems];
                        if (editManualTotalGstRate !== "") {
                            const currentSum = items.reduce((acc, it) => acc + (Number(it.gst_amount) || 0), 0);
                            const diff = editGstAmount - currentSum;
                            if (diff !== 0 && items.length > 0) {
                                const last = items.length - 1;
                                items[last] = {
                                    ...items[last],
                                    gst_amount: (Number(items[last].gst_amount) || 0) + diff,
                                    total_amount: (Number(items[last].subtotal) || 0) + (Number(items[last].gst_amount) || 0) + diff
                                };
                            }
                        }
                        return items.map(it => {
                            const liId = parseInt(it.line_item_id);
                            return {
                                line_item_id: isNaN(liId) ? null : liId,
                                item: it.item || "Unknown Item",
                                uom: it.uom || "Nos",
                                quantity: parseFloat(it.quantity) || 0,
                                unit_price: parseFloat(it.unit_price) || 0,
                                gst_rate: parseFloat(it.gst_rate) || 0,
                                subtotal: parseFloat(it.subtotal) || 0,
                                gst_amount: parseFloat(it.gst_amount) || 0,
                                total_amount: parseFloat(it.total_amount) || 0
                            };
                        });
                    })(),
                    delivery_challan_url: editingSale.delivery_challan_url || null,
                    invoice_number: buildInvoiceStr(editInvoiceNumber, editInvoiceSuffix, "Jbengg-") || null,
                    invoice_date: editInvoiceDate || null,
                    dispatched_through: editDispatchedThrough || null,
                    e_way_bill_no: editGrandTotal >= 50000 ? (editEWayBillNo || null) : null,
                    buyers_order_no: editBuyersOrderNo || null,
                    dispatch_from: editDispatchFrom || null,
                    ship_to: editShipTo || null,
                    bill_to: editBillTo || null,
                    payment_terms: editPaymentTerms || null,
                    payment_note: editPaymentNote || null,
                    invoice_url: editInvoiceUrl || null,
                    e_way_bill_url: editGrandTotal >= 50000 ? (editEWayBillUrl || null) : null,
                    payment_status: editPaymentStatus,
                    hsn_code: editHsnCode || null,
                    updated_by: getCurrentUser(),
                }
            });
            await activityMutation.mutateAsync({
                id: editingSale.id,
                body: { action: "Sale Updated", note: "Sale details were modified", by: getCurrentUser(), payment_status: editPaymentStatus },
            });
            toast.success("Sale details updated");
            setEditOpen(false);
            setEditingSale(null);
        } catch (e) {
            toast.error(e.message);
        }
    };

    const handleEditInvoiceUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;
        const oversized = files.find(f => f.size > 1 * 1024 * 1024);
        if (oversized) {
            toast.error(`"${oversized.name}" is too large! Maximum allowed size is 1 MB per file.`);
            e.target.value = "";
            return;
        }
        const tid = toast.loading(`Uploading ${files.length} invoice(s)...`);
        try {
            const urls = [];
            for (const file of files) {
                const data = await uploadInvoiceFile(file);
                urls.push(data.file_url);
            }
            const current = editInvoiceUrl ? editInvoiceUrl.split(";") : [];
            setEditInvoiceUrl([...current, ...urls].join(";"));
            toast.success("Invoices updated", { id: tid });
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleEditEWayBillUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;
        const oversized = files.find(f => f.size > 1 * 1024 * 1024);
        if (oversized) {
            toast.error(`"${oversized.name}" is too large! Maximum allowed size is 1 MB per file.`);
            e.target.value = "";
            return;
        }
        const tid = toast.loading(`Uploading ${files.length} e-way bill(s)...`);
        try {
            const urls = [];
            for (const file of files) {
                const data = await uploadInvoiceFile(file);
                urls.push(data.file_url);
            }
            const current = editEWayBillUrl ? editEWayBillUrl.split(";") : [];
            setEditEWayBillUrl([...current, ...urls].join(";"));
            toast.success("e-Way bills updated", { id: tid });
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleDeliveryChallanUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;
        const oversized = files.find(f => f.size > 1 * 1024 * 1024);
        if (oversized) {
            toast.error(`"${oversized.name}" is too large! Maximum allowed size is 1 MB per file.`);
            e.target.value = "";
            return;
        }
        const tid = toast.loading(`Uploading ${files.length} challan(s)...`);
        try {
            const urls = [];
            for (const file of files) {
                const data = await uploadInvoiceFile(file);
                urls.push(data.file_url);
            }
            const current = deliveryChallanUrl ? deliveryChallanUrl.split(";") : [];
            setDeliveryChallanUrl([...current, ...urls].join(";"));
            toast.success("Challans uploaded", { id: tid });
        } catch (err) {
            toast.error("Upload failed: " + err.message, { id: tid });
        }
    };

    const handleMarkDelivered = async () => {
        if (!markDeliveredTarget) return;
        if (!deliveryChallanUrl) {
            toast.error("Please upload a delivery challan document");
            return;
        }
        try {
            await updateMutation.mutateAsync({
                id: markDeliveredTarget.id,
                body: {
                    delivery_status: "Delivered",
                    delivery_challan_url: deliveryChallanUrl,
                    updated_by: getCurrentUser()
                }
            });
            await activityMutation.mutateAsync({
                id: markDeliveredTarget.id,
                body: { action: "Marked Delivered", note: "Sale marked as delivered with challan document.", payment_status: markDeliveredTarget.payment_status, by: getCurrentUser() },
            });
            toast.success("Sale marked as Delivered");
            setMarkDeliveredOpen(false);
            setMarkDeliveredTarget(null);
        } catch (e) {
            toast.error(e.message);
        }
    };

    const poCalc = useMemo(() => {
        if (!poData || !dispatchQty) return null;
        return calcAmounts({
            unit_price: manualUnitPrice,
            gst: manualGstRate,
            freight: manualFreight
        }, Number(dispatchQty));
    }, [poData, dispatchQty, manualUnitPrice, manualGstRate, manualFreight]);



    const uniqueClientsForAdd = useMemo(() => {
        const clients = new Set(orders.map(o => o.client_name).filter(Boolean));
        return Array.from(clients).sort((a, b) => {
            const cleanA = a.replace(/^M\/s\.?\s*/i, "").trim().toLowerCase();
            const cleanB = b.replace(/^M\/s\.?\s*/i, "").trim().toLowerCase();
            return cleanA.localeCompare(cleanB);
        });
    }, [orders]);

    const filteredSales = useMemo(() => {
        if (!search.trim()) return sales;
        const q = search.toLowerCase();
        return sales.filter((s) =>
            (s.po_number || "").toLowerCase().includes(q) ||
            (s.client_name || "").toLowerCase().includes(q) ||
            (s.item || "").toLowerCase().includes(q) ||
            (s.project || "").toLowerCase().includes(q) ||
            (s.invoice_number || "").toLowerCase().includes(q)
        );
    }, [sales, search]);

    const allVisibleSelected = filteredSales.length > 0 && filteredSales.every((s) => selectedIds.has(s.id));
    const toggleSelectAll = () => {
        setSelectedIds(allVisibleSelected ? new Set() : new Set(filteredSales.map((s) => s.id)));
    };
    const toggleSelectOne = (id) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const uniqueSaleItems = useMemo(() => {
        if (!editingSale || !editingSale.items) return [];
        const unique = [];
        const seen = new Set();
        editingSale.items.forEach(it => {
            if (it.item && !seen.has(it.item)) {
                seen.add(it.item);
                unique.push(it);
            }
        });
        return unique;
    }, [editingSale]);

    return (
        <TooltipProvider>
        <div className="space-y-6">
            <div className="text-center space-y-1">
                <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-foreground">Sales</h2>
                <p className="text-sm text-muted-foreground">Manage dispatch, invoicing, payments and activity tracking.</p>
            </div>
            {selectedIds.size > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5">
                    <span className="text-sm font-medium text-foreground">{selectedIds.size} selected</span>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>Clear</Button>
                        <Button variant="destructive" size="sm" onClick={() => setBulkDeleteConfirmOpen(true)}>
                            <Trash2 className="h-4 w-4 mr-2" /> Delete Selected
                        </Button>
                    </div>
                </div>
            )}
            <div className="flex flex-wrap items-end justify-end gap-3">
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={handleSalesExport} className="border-green-500 text-green-700 hover:bg-green-50">
                        <Download className="h-4 w-4 mr-2" /> Export Excel
                    </Button>
                    {!isReadOnly && (
                    <Button variant="outline" onClick={() => { setSalesImportFile(null); setSalesImportResult(null); setSalesImportOpen(true); }} className="border-blue-500 text-blue-700 hover:bg-blue-50">
                        <Upload className="h-4 w-4 mr-2" /> Import Excel
                    </Button>
                    )}
                    {!isReadOnly && (
                    <Button onClick={() => setAddOpen(true)} className="bg-gradient-primary hover:opacity-90 shadow-elegant">
                        <Plus className="h-4 w-4 mr-2" /> Add New Sale
                    </Button>
                    )}
                </div>
            </div>

            {/* Add New Sale Dialog */}
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Add New Sales Invoice</DialogTitle></DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-1">
                            <Label>Client *</Label>
                            <Select value={selectedClientForAdd} onValueChange={(val) => { setSelectedClientForAdd(val); setSelectedPO(""); setPoData(null); setDispatchItems([]); }}>
                                <SelectTrigger><SelectValue placeholder="Select Client" /></SelectTrigger>
                                <SelectContent>
                                    <div className="max-h-[280px] overflow-y-auto overscroll-contain scroll-smooth">
                                        {uniqueClientsForAdd.map((c) => (
                                            <SelectItem key={c} value={c}>{c}</SelectItem>
                                        ))}
                                        {uniqueClientsForAdd.length === 0 && (
                                            <div className="p-2 text-sm text-muted-foreground">
                                                {qc.isFetching({ queryKey: ["purchase-orders"] }) ? "Loading Clients..." : "No Clients available"}
                                            </div>
                                        )}
                                    </div>
                                </SelectContent>
                            </Select>
                        </div>
                        {selectedClientForAdd && (
                            <div className="space-y-1">
                                <Label>Purchase Order No. *</Label>
                                <Select value={selectedPO} onValueChange={handlePOChange}>
                                    <SelectTrigger><SelectValue placeholder="Select PO Number" /></SelectTrigger>
                                    <SelectContent>
                                        {orders.filter(o => o.client_name === selectedClientForAdd).length > 0
                                            ? (
                                                <div className="max-h-[280px] overflow-y-auto overscroll-contain scroll-smooth">
                                                    {orders.filter(o => o.client_name === selectedClientForAdd).map((o) => (
                                                        <SelectItem key={o.id} value={o.po_number}>
                                                            {o.po_number}
                                                        </SelectItem>
                                                    ))}
                                                </div>
                                            )
                                            : <div className="p-2 text-sm text-muted-foreground">
                                                No POs available for this client
                                              </div>
                                        }
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {poData && (
                            <div className="space-y-6">

                                {/* AUTO-FILLED INFO */}
                                <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Auto-filled from PO</p>
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                        <Field label="Client" value={poData.client_name} />
                                        <Field label="Project" value={poData.project} />
                                        {(!poData.line_items || poData.line_items.length <= 1) && (
                                            <>
                                                <Field label="Item" value={poData.item} full />
                                                <Field label="Total Qty" value={`${poData.total_quantity} ${poData.uom || "Nos"}`} />
                                                <Field label="Unit Price" value={inr(poData.unit_price)} />
                                            </>
                                        )}
                                        <Field label="GST %" value={`${poData.gst || 0}%`} />
                                        <Field label="Freight" value={inr(poData.freight)} />
                                        <Field label="Payment Terms" value={poData.payment_terms} full />
                                        {poData.validity_date && <Field label="Validity" value={fmtDate(poData.validity_date)} />}
                                    </div>
                                </div>


                                {/* 1. Invoice Details */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                    <div className="space-y-1">
                                        <Label>Invoice Date *</Label>
                                        <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} min="2026-04-01" />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
                                    <div className="space-y-1">
                                        <Label>Invoice Number (Manual) <span className="text-red-600">*</span></Label>
                                        <InvoiceInput value={manualInvoiceNumber} onChange={setManualInvoiceNumber} prefix="Jbengg-" suffix={invoiceSuffix} setSuffix={setInvoiceSuffix} isAdmin={isAdmin} storageKey="salesInvoiceSuffix" />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Upload Invoice Document(s) {invoiceUrl && <span className="ml-1 text-primary">({invoiceUrl.split(";").filter(Boolean).length})</span>}</Label>
                                        <div className="space-y-2">
                                            <Input type="file" multiple className="hidden" id="invoice-file-upload" onChange={handleInvoiceUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                            <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("invoice-file-upload").click()}>
                                                <FileText className={`h-4 w-4 mr-2 ${invoiceUrl ? "text-green-500" : "text-red-500"}`} />
                                                {invoiceUrl ? `${invoiceUrl.split(";").length} File(s) Uploaded` : "Upload Invoice(s)"}
                                            </Button>
                                            {invoiceUrl && (
                                                <div className="grid grid-cols-1 gap-2 mt-2">
                                                    {invoiceUrl.split(";").map((url, i) => (
                                                        <FileItem key={i} url={url} onRemove={() => handleRemoveFile("invoice", url)} />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* 2. e-Way Bill Details (Visible & Mandatory ONLY if invoice total >= ₹50,000) */}
                                {isAddEWayRequired && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-foreground font-semibold">e-Way Bill No. <span className="text-red-600">*</span></Label>
                                                <span className="text-[10px] font-semibold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                                                    Mandatory (≥ ₹50,000)
                                                </span>
                                            </div>
                                            <Input
                                                placeholder="Enter e-Way bill number"
                                                value={eWayBillNo}
                                                onChange={(e) => setEWayBillNo(e.target.value)}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-foreground font-semibold">
                                                    Upload e-Way Bill Document(s) <span className="text-red-600">*</span>
                                                    {eWayBillUrl && <span className="ml-1 text-primary">({eWayBillUrl.split(";").filter(Boolean).length})</span>}
                                                </Label>
                                            </div>
                                            <div className="space-y-2">
                                                <Input type="file" multiple className="hidden" id="eway-file-upload" onChange={handleEWayBillUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                                <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("eway-file-upload").click()}>
                                                    <Receipt className={`h-4 w-4 mr-2 ${eWayBillUrl ? "text-green-500" : "text-amber-500"}`} />
                                                    {eWayBillUrl ? `${eWayBillUrl.split(";").length} File(s) Uploaded` : "Upload e-Way Bill(s)"}
                                                </Button>
                                                {eWayBillUrl && (
                                                    <div className="grid grid-cols-1 gap-2 mt-2">
                                                        {eWayBillUrl.split(";").map((url, i) => (
                                                            <FileItem key={i} url={url} onRemove={() => handleRemoveFile("eway", url)} />
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* 4. Dispatched Through */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                    <div className="space-y-1">
                                        <Label>Dispatched Through (Manual)</Label>
                                        <Input
                                            placeholder="Enter courier/transport name"
                                            value={dispatchedThrough}
                                            onChange={(e) => setDispatchedThrough(e.target.value)}
                                        />
                                    </div>
                                </div>

                                {/* Addresses */}
                                <div className="space-y-4 pt-2 border-t border-border">
                                    <div className="space-y-1">
                                        <Label>Dispatch From (Source Address)</Label>
                                        <Select
                                            value={dispatchFrom || ""}
                                            onValueChange={(val) => setDispatchFrom(val)}
                                        >
                                            <SelectTrigger>
                                                <SelectValue placeholder="Select dispatch address" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {companyAddresses.map((addr) => (
                                                    <SelectItem key={addr.id} value={addr.address_text}>
                                                        {addr.title} {addr.is_default ? "(Default)" : ""}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        {dispatchFrom && (
                                            <div className="mt-2 p-3 text-xs bg-muted/50 rounded-md border border-border/50 whitespace-pre-wrap font-sans text-muted-foreground leading-relaxed">
                                                {dispatchFrom}
                                            </div>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <Label>Ship To (Delivery Address) *</Label>
                                            <Textarea
                                                placeholder="Enter delivery address"
                                                value={shipTo}
                                                onChange={(e) => setShipTo(e.target.value)}
                                                rows={3}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label>Bill To (Billing Address) *</Label>
                                            <Textarea
                                                placeholder="Enter billing address"
                                                value={billTo}
                                                onChange={(e) => setBillTo(e.target.value)}
                                                rows={3}
                                            />
                                        </div>
                                    </div>

                                </div>

                                {/* ITEM DISPATCH SECTION (Form and List) */}
                                <div className="space-y-4">
                                    <div className="space-y-4 pt-4 border-t border-border">
                                        <div className="space-y-1">
                                            <Label>Item Name (Select from PO) *</Label>
                                            <Select value={selectedLineItemId} onValueChange={handleItemChange}>
                                                <SelectTrigger>
                                                    <SelectValue placeholder={manualItem || "Select an item"} />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {poData.line_items?.length > 0 ? (
                                                        poData.line_items.map((li) => (
                                                            <SelectItem key={li.id} value={li.id.toString()}>
                                                                {li.item} ({getRealTimePending(li.id)} pending)
                                                            </SelectItem>
                                                        ))
                                                    ) : (
                                                        <SelectItem value="default">{poData.item} ({getRealTimePending("default")} pending)</SelectItem>
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                                            <div className="space-y-1">
                                                <Label>Rate (Rate)</Label>
                                                <Input type="number" step="0.01" min="0" value={manualUnitPrice} onChange={e => setManualUnitPrice(e.target.value)} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label>GST %</Label>
                                                <Input type="number" value={manualGstRate} onChange={e => setManualGstRate(e.target.value)} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label>UOM (from PO)</Label>
                                                <Input value={manualUom} disabled readOnly className="h-10 bg-muted/50" />
                                            </div>
                                            <div className="space-y-1">
                                                <div className="flex justify-between items-center">
                                                    <Label>Qty</Label>
                                                    {selectedLineItemId && (
                                                        <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-100">
                                                            Pending: {getRealTimePending(selectedLineItemId)}
                                                        </span>
                                                    )}
                                                </div>
                                                <Input 
                                                    type="number" 
                                                    placeholder={selectedLineItemId ? `Max: ${getRealTimePending(selectedLineItemId)}` : ""}
                                                    value={dispatchQty} 
                                                    onChange={(e) => setDispatchQty(e.target.value)} 
                                                />
                                            </div>
                                        </div>
                                        <Button type="button" variant="outline" className="w-full border-dashed border-primary text-primary hover:bg-primary/5" onClick={addItemToDispatch}>
                                            <Plus className="h-4 w-4 mr-2" /> Add Item to this Dispatch
                                        </Button>
                                    </div>

                                    {dispatchItems.length > 0 && (
                                        <div className="space-y-3 pt-4 border-t border-border">
                                            <Label className="text-xs font-semibold text-primary uppercase">Items in this Dispatch</Label>
                                            <div className="rounded-lg border border-border overflow-hidden">
                                                <table className="w-full text-xs text-left">
                                                    <thead className="bg-muted text-muted-foreground font-medium border-b border-border">
                                                        <tr>
                                                            <th className="p-2">Item Name</th>
                                                            <th className="p-2 text-center">PO Pending</th>
                                                            <th className="p-2 text-center">Dispatch Qty</th>
                                                            <th className="p-2 text-right">Rate</th>
                                                            <th className="p-2 text-right">GST</th>
                                                            <th className="p-2 text-right">Total</th>
                                                            <th className="p-2"></th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {dispatchItems.map((item, idx) => (
                                                            <tr key={idx} className="border-b border-border/50">
                                                                <td className="p-2">
                                                                    <div className="font-medium">{item.item}</div>
                                                                </td>
                                                                <td className="p-2 text-center text-muted-foreground">{item.po_pending} {item.uom}</td>
                                                                <td className="p-2 text-center font-semibold text-primary">{item.quantity} {item.uom}</td>
                                                                <td className="p-2 text-right">{inr(item.unit_price)}</td>
                                                                <td className="p-2 text-right">{inr(item.gst_amount)} ({item.gst_rate}%)</td>
                                                                <td className="p-2 text-right font-bold">{inr(item.total_amount)}</td>
                                                                <td className="p-2">
                                                                    <Button variant="ghost" size="sm" onClick={() => removeItemFromDispatch(idx)} className="h-6 w-6 p-0 text-destructive">
                                                                        <X className="h-3 w-3" />
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                                <div className="p-2 bg-primary/5 flex flex-wrap justify-between items-center text-[11px] gap-4">
                                                    {(() => {
                                                        const subtotal = dispatchItems.reduce((acc, i) => acc + i.subtotal, 0);
                                                        const calculatedGstAmt = dispatchItems.reduce((acc, i) => acc + i.gst_amount, 0);
                                                        const freight = Number(manualFreight) || 0;
                                                        const discounting = Number(manualDiscountingCharges) || 0;

                                                        let finalGstAmt = calculatedGstAmt;
                                                        if (manualTotalGstRate !== "") {
                                                            finalGstAmt = Math.round(subtotal * (Number(manualTotalGstRate) / 100));
                                                        }

                                                        let applicableFreightGstRate = 18;
                                                        if (manualTotalGstRate !== "") {
                                                            applicableFreightGstRate = Number(manualTotalGstRate) || 18;
                                                        } else if (dispatchItems.length > 0) {
                                                            const itemWithGst = dispatchItems.find(it => (Number(it.gst_rate) || 0) > 0);
                                                            applicableFreightGstRate = itemWithGst ? Number(itemWithGst.gst_rate) : 18;
                                                        }
                                                        const isFreightWithGst = (manualFreightGstType || "Without GST") === "With GST";
                                                        const freightGstAmt = isFreightWithGst ? Math.round(freight * (applicableFreightGstRate / 100)) : 0;
                                                        const isDiscountingWithGst = (manualDiscountingGstType || "Without GST") === "With GST";
                                                        const discountingGstAmt = isDiscountingWithGst ? Math.round(discounting * (applicableFreightGstRate / 100)) : 0;
                                                        const totalGst = finalGstAmt + freightGstAmt + discountingGstAmt;
                                                        const totalPayable = subtotal + totalGst + freight + discounting;

                                                        return (
                                                            <>
                                                                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                                                                    <span className="text-muted-foreground">Total Basic: <b className="text-foreground">{inr(subtotal)}</b></span>
                                                                    <span className="text-muted-foreground">Total GST: <b className="text-foreground">{inr(totalGst)}</b></span>
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-muted-foreground whitespace-nowrap">Freight:</span>
                                                                        <Input
                                                                            type="number"
                                                                            className="h-7 w-20 text-[11px] py-0 px-2"
                                                                            placeholder="0"
                                                                            value={manualFreight}
                                                                            onChange={(e) => setManualFreight(e.target.value)}
                                                                        />
                                                                        <select
                                                                            value={manualFreightGstType || "Without GST"}
                                                                            onChange={(e) => setManualFreightGstType(e.target.value)}
                                                                            className="h-7 px-1.5 text-[11px] font-semibold rounded-md border border-input bg-background text-foreground outline-none focus:border-primary shadow-sm cursor-pointer"
                                                                        >
                                                                            <option value="Without GST">Without GST</option>
                                                                            <option value="With GST">With GST</option>
                                                                        </select>
                                                                    </div>
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-muted-foreground whitespace-nowrap">Add Miscellaneous:</span>
                                                                        <Input
                                                                            type="number"
                                                                            className="h-7 w-20 text-[11px] py-0 px-2"
                                                                            placeholder="0"
                                                                            value={manualDiscountingCharges}
                                                                            onChange={(e) => setManualDiscountingCharges(e.target.value)}
                                                                        />
                                                                        <select
                                                                            value={manualDiscountingGstType || "Without GST"}
                                                                            onChange={(e) => setManualDiscountingGstType(e.target.value)}
                                                                            className="h-7 px-1.5 text-[11px] font-semibold rounded-md border border-input bg-background text-foreground outline-none focus:border-primary shadow-sm cursor-pointer"
                                                                        >
                                                                            <option value="Without GST">Without GST</option>
                                                                            <option value="With GST">With GST</option>
                                                                        </select>
                                                                    </div>
                                                                </div>
                                                                <div className="font-bold text-primary text-sm">
                                                                    Total Payable: {inr(totalPayable)}
                                                                </div>
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* HSN/SAC */}
                                <div className="space-y-1 pt-2 border-t border-border">
                                    <Label>HSN/SAC</Label>
                                    <Input
                                        placeholder="Enter HSN/SAC code"
                                        value={hsnCode}
                                        onChange={(e) => setHsnCode(e.target.value)}
                                    />
                                </div>

                                {/* Payment Status */}
                                <div className="space-y-1 pt-2 border-t border-border">
                                    <Label>Payment Status</Label>
                                    <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {PAYMENT_STATUS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => { setAddOpen(false); setSelectedClientForAdd(""); setSelectedPO(""); }}>Cancel</Button>
                        <Button onClick={handleAddSale} className="bg-gradient-primary" disabled={createMutation.isPending}>Add Sales Invoice</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Edit Sale Dialog */}
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Edit Sale: {editingSale?.po_number}</DialogTitle></DialogHeader>
                            {editingSale && (
                                <div className="space-y-4 py-2">
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                        <Field label="Items" value={editingSale.item} full />
                                        <Field label="Dispatched Qty" value={`${editingSale.dispatched_qty} ${editingSale.uom || "Nos"}`} />
                                    </div>
                                    <div className="rounded-lg border border-border bg-muted/50 overflow-hidden">
                                        <div className="bg-muted px-3 py-2 text-xs font-semibold uppercase tracking-wider">Item Details (Editable)</div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-xs">
                                                <thead className="bg-muted/30">
                                                    <tr>
                                                        <th className="text-left p-2">Item</th>
                                                        <th className="text-center p-2 w-16">UOM</th>
                                                        <th className="text-center p-2 w-24">Qty</th>
                                                        <th className="text-right p-2 w-24">Rate</th>
                                                        <th className="text-right p-2 w-20">GST %</th>
                                                        <th className="text-right p-2 w-28">Total</th>
                                                        <th className="text-center p-2 w-10"></th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {editItems.map((item, idx) => (
                                                        <tr key={idx} className="border-t border-border/50">
                                                            <td className="p-2">
                                                                <Select 
                                                                    value={item.item || ""} 
                                                                    onValueChange={(val) => {
                                                                        const found = uniqueSaleItems.find(li => li.item === val);
                                                                        if (found) {
                                                                            const newItems = [...editItems];
                                                                            const q = Number(item.quantity) || 0;
                                                                            const p = Number(found.unit_price) || 0;
                                                                            const gstVal = Number(found.gst_rate) || 0;
                                                                            const sub = round2(q * p);
                                                                            const gstAmt = round2(sub * gstVal / 100);
                                                                            newItems[idx] = {
                                                                                ...newItems[idx],
                                                                                item: val,
                                                                                uom: found.uom || "Nos",
                                                                                unit_price: p,
                                                                                gst_rate: gstVal,
                                                                                subtotal: sub,
                                                                                gst_amount: gstAmt,
                                                                                total_amount: sub + gstAmt,
                                                                                line_item_id: found.line_item_id
                                                                            };
                                                                            setEditItems(newItems);
                                                                        }
                                                                    }}
                                                                >
                                                                    <SelectTrigger className="h-8 text-xs bg-background">
                                                                        <SelectValue placeholder="Select Item" />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {uniqueSaleItems.map((li) => (
                                                                            <SelectItem key={li.item} value={li.item}>
                                                                                {li.item}
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </td>
                                                            <td className="p-2 text-center">
                                                                <Input disabled className="h-8 text-xs text-center bg-muted" value={item.uom || "Nos"} />
                                                            </td>
                                                            <td className="p-2 text-center">
                                                                <Input type="number" className="h-8 text-xs text-center bg-background px-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={item.quantity} onChange={e => updateEditItem(idx, "quantity", e.target.value)} />
                                                            </td>
                                                            <td className="p-2 text-right">
                                                                <Input type="number" step="0.01" min="0" className="h-8 text-xs text-right bg-background px-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={item.unit_price} onChange={e => updateEditItem(idx, "unit_price", e.target.value)} />
                                                            </td>
                                                            <td className="p-2 text-right">
                                                                <Input type="number" className="h-8 text-xs text-right bg-background px-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={item.gst_rate} onChange={e => updateEditItem(idx, "gst_rate", e.target.value)} />
                                                            </td>
                                                            <td className="p-2 text-right font-bold">{inr((Number(item.subtotal) || 0) + (Number(item.gst_amount) || 0))}</td>
                                                            <td className="p-2 text-center">
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                                                    onClick={() => removeEditItem(idx)}
                                                                    title="Remove item"
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <div className="bg-primary/5 p-3 flex flex-wrap justify-between items-center text-[11px] border-t border-border">
                                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-muted-foreground whitespace-nowrap">Freight:</span>
                                                    <Input
                                                        type="number"
                                                        className="h-7 w-20 text-right text-[11px] bg-background"
                                                        value={editManualFreight}
                                                        onChange={(e) => setEditManualFreight(e.target.value)}
                                                    />
                                                    <select
                                                        value={editManualFreightGstType || "Without GST"}
                                                        onChange={(e) => setEditManualFreightGstType(e.target.value)}
                                                        className="h-7 px-1.5 text-[11px] font-semibold rounded-md border border-input bg-background text-foreground outline-none focus:border-primary shadow-sm cursor-pointer"
                                                    >
                                                        <option value="Without GST">Without GST</option>
                                                        <option value="With GST">With GST</option>
                                                    </select>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-muted-foreground whitespace-nowrap">Add Miscellaneous:</span>
                                                    <Input
                                                        type="number"
                                                        className="h-7 w-20 text-right text-[11px] bg-background"
                                                        value={editManualDiscountingCharges}
                                                        onChange={(e) => setEditManualDiscountingCharges(e.target.value)}
                                                    />
                                                    <select
                                                        value={editManualDiscountingGstType || "Without GST"}
                                                        onChange={(e) => setEditManualDiscountingGstType(e.target.value)}
                                                        className="h-7 px-1.5 text-[11px] font-semibold rounded-md border border-input bg-background text-foreground outline-none focus:border-primary shadow-sm cursor-pointer"
                                                    >
                                                        <option value="Without GST">Without GST</option>
                                                        <option value="With GST">With GST</option>
                                                    </select>
                                                </div>
                                                <span className="text-muted-foreground">Without GST Amount: <b className="text-foreground">{inr(editSubtotal)}</b></span>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-muted-foreground whitespace-nowrap">GST:</span>
                                                    <span className="text-foreground font-bold">{inr(editGstAmount)}</span>
                                                </div>
                                            </div>
                                            <div className="text-sm font-bold text-primary">
                                                Total Amount (with GST): {inr(editGrandTotal)}
                                            </div>
                                        </div>
                                    </div>
                            {/* 1. Invoice Details */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                <div className="space-y-1">
                                    <Label>Invoice Date *</Label>
                                    <Input type="date" value={editInvoiceDate} onChange={(e) => setEditInvoiceDate(e.target.value)} />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
                                <div className="space-y-1">
                                    <Label>Invoice Number <span className="text-red-600">*</span></Label>
                                    <InvoiceInput value={editInvoiceNumber} onChange={setEditInvoiceNumber} prefix="Jbengg-" suffix={editInvoiceSuffix} setSuffix={setEditInvoiceSuffix} isAdmin={isAdmin} storageKey="salesInvoiceSuffix" />
                                </div>
                                <div className="space-y-1">
                                    <Label>Upload Updated Invoice Document(s) {editInvoiceUrl && <span className="ml-1 text-primary">({editInvoiceUrl.split(";").filter(Boolean).length})</span>}</Label>
                                    <div className="space-y-2">
                                        <Input type="file" multiple className="hidden" id="edit-invoice-file-upload" onChange={handleEditInvoiceUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                        <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("edit-invoice-file-upload").click()}>
                                            <FileText className={`h-4 w-4 mr-2 ${editInvoiceUrl ? "text-green-500" : "text-red-500"}`} />
                                            {editInvoiceUrl ? `${editInvoiceUrl.split(";").length} File(s) Uploaded` : "Upload Invoice(s)"}
                                        </Button>
                                        {editInvoiceUrl && (
                                            <div className="grid grid-cols-1 gap-2 mt-2">
                                                {editInvoiceUrl.split(";").map((url, i) => (
                                                    <FileItem key={i} url={url} onRemove={() => handleRemoveFile("edit-invoice", url)} />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* 2. e-Way Bill Details (Visible & Mandatory ONLY if invoice total >= ₹50,000) */}
                            {isEditEWayRequired && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-foreground font-semibold">e-Way Bill No. <span className="text-red-600">*</span></Label>
                                            <span className="text-[10px] font-semibold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                                                Mandatory (≥ ₹50,000)
                                            </span>
                                        </div>
                                        <Input value={editEWayBillNo} onChange={(e) => setEditEWayBillNo(e.target.value)} />
                                    </div>
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-foreground font-semibold">
                                                Upload Updated e-Way Bill Document(s) <span className="text-red-600">*</span>
                                                {editEWayBillUrl && <span className="ml-1 text-primary">({editEWayBillUrl.split(";").filter(Boolean).length})</span>}
                                            </Label>
                                        </div>
                                        <div className="space-y-2">
                                            <Input type="file" multiple className="hidden" id="edit-eway-file-upload" onChange={handleEditEWayBillUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                            <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("edit-eway-file-upload").click()}>
                                                <Receipt className={`h-4 w-4 mr-2 ${editEWayBillUrl ? "text-green-500" : "text-amber-500"}`} />
                                                {editEWayBillUrl ? `${editEWayBillUrl.split(";").length} File(s) Uploaded` : "Upload e-Way Bill(s)"}
                                            </Button>
                                            {editEWayBillUrl && (
                                                <div className="grid grid-cols-1 gap-2 mt-2">
                                                    {editEWayBillUrl.split(";").map((url, i) => (
                                                        <FileItem key={i} url={url} onRemove={() => handleRemoveFile("edit-eway", url)} />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* 4. Dispatched Through */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                <div className="space-y-1">
                                    <Label>Dispatched Through</Label>
                                    <Input value={editDispatchedThrough} onChange={(e) => setEditDispatchedThrough(e.target.value)} />
                                </div>
                            </div>

                            {/* Addresses */}
                            <div className="space-y-4 pt-2 border-t border-border">
                                <div className="space-y-1">
                                    <Label>Dispatch From (Source Address)</Label>
                                    <Select
                                        value={editDispatchFrom || ""}
                                        onValueChange={(val) => setEditDispatchFrom(val)}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Select dispatch address" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {companyAddresses.map((addr) => (
                                                <SelectItem key={addr.id} value={addr.address_text}>
                                                    {addr.title} {addr.is_default ? "(Default)" : ""}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {editDispatchFrom && (
                                        <div className="mt-2 p-3 text-xs bg-muted/50 rounded-md border border-border/50 whitespace-pre-wrap font-sans text-muted-foreground leading-relaxed">
                                            {editDispatchFrom}
                                        </div>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <Label>Ship To (Delivery Address)</Label>
                                        <Textarea value={editShipTo} onChange={(e) => setEditShipTo(e.target.value)} rows={3} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Bill To (Billing Address)</Label>
                                        <Textarea value={editBillTo} onChange={(e) => setEditBillTo(e.target.value)} rows={3} />
                                    </div>
                                </div>
                            </div>

                            {/* HSN/SAC */}
                            <div className="space-y-1 pt-2 border-t border-border">
                                <Label>HSN/SAC</Label>
                                <Input
                                    placeholder="Enter HSN/SAC code"
                                    value={editHsnCode}
                                    onChange={(e) => setEditHsnCode(e.target.value)}
                                />
                            </div>

                            {/* Payment Status */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                                <div className="space-y-1">
                                    <Label>Payment Status</Label>
                                    <Select value={editPaymentStatus} onValueChange={setEditPaymentStatus}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {PAYMENT_STATUS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label>Update Note</Label>
                                    <Input placeholder="Optional note about this edit" value={editPaymentNote} onChange={(e) => setEditPaymentNote(e.target.value)} />
                                </div>
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                        <Button onClick={handleUpdateSale} className="bg-gradient-primary" disabled={updateMutation.isPending}>Save Changes</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>



            {/* Dispatch More Dialog */}
            <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {dispatchTarget ? "Add Items to Existing Dispatch" : "Quick Dispatch"}: {dispatchTarget?.po_number || poData?.po_number}
                        </DialogTitle>
                    </DialogHeader>
                    {poData && (
                        <div className="space-y-4 py-2">
                            <div className="space-y-4">
                                <div className="space-y-1">
                                    <Label>Item Name (Select from PO) *</Label>
                                    <Select value={selectedLineItemId} onValueChange={handleItemChange}>
                                        <SelectTrigger>
                                            <SelectValue placeholder={manualItem || "Select an item"} />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {poData.line_items?.length > 0 ? (
                                                poData.line_items.map((li) => (
                                                    <SelectItem key={li.id} value={li.id.toString()}>
                                                        {li.item} ({getRealTimePending(li.id)} pending)
                                                    </SelectItem>
                                                ))
                                            ) : (
                                                <SelectItem value="default">{poData.item} ({getRealTimePending("default")} pending)</SelectItem>
                                            )}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <Label>Invoice No. <span className="text-red-600">*</span></Label>
                                        <InvoiceInput value={manualInvoiceNumber} onChange={setManualInvoiceNumber} prefix="Jbengg-" suffix={invoiceSuffix} setSuffix={setInvoiceSuffix} isAdmin={isAdmin} storageKey="salesInvoiceSuffix" />
                                    </div>
                                    {isDispatchEWayRequired && (
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-foreground font-semibold">e-Way Bill No. <span className="text-red-600">*</span></Label>
                                                <span className="text-[10px] font-semibold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                                                    Mandatory (≥ ₹50,000)
                                                </span>
                                            </div>
                                            <Input placeholder="Enter e-Way bill number" value={eWayBillNo} onChange={e => setEWayBillNo(e.target.value)} />
                                        </div>
                                    )}
                                </div>
                                <div className={`grid grid-cols-1 ${isDispatchEWayRequired ? "sm:grid-cols-2" : ""} gap-4`}>
                                    <div className="space-y-1">
                                        <Label>Upload Invoice Document(s) {invoiceUrl && <span className="ml-1 text-primary">({invoiceUrl.split(";").filter(Boolean).length})</span>}</Label>
                                        <div className="space-y-2">
                                            <Input type="file" multiple className="hidden" id="dispatch-invoice-file-upload" onChange={handleInvoiceUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                            <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("dispatch-invoice-file-upload").click()}>
                                                <FileText className={`h-4 w-4 mr-2 ${invoiceUrl ? "text-green-500" : "text-red-500"}`} />
                                                {invoiceUrl ? `${invoiceUrl.split(";").length} File(s) Uploaded` : "Upload Invoice(s)"}
                                            </Button>
                                            {invoiceUrl && (
                                                <div className="grid grid-cols-1 gap-2 mt-2">
                                                    {invoiceUrl.split(";").map((url, i) => (
                                                        <FileItem key={i} url={url} onRemove={() => handleRemoveFile("invoice", url)} />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    {isDispatchEWayRequired && (
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-foreground font-semibold">
                                                    Upload e-Way Bill Document(s) <span className="text-red-600">*</span>
                                                    {eWayBillUrl && <span className="ml-1 text-primary">({eWayBillUrl.split(";").filter(Boolean).length})</span>}
                                                </Label>
                                            </div>
                                            <div className="space-y-2">
                                                <Input type="file" multiple className="hidden" id="dispatch-eway-file-upload" onChange={handleEWayBillUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                                <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("dispatch-eway-file-upload").click()}>
                                                    <Receipt className={`h-4 w-4 mr-2 ${eWayBillUrl ? "text-green-500" : "text-amber-500"}`} />
                                                    {eWayBillUrl ? `${eWayBillUrl.split(";").length} File(s) Uploaded` : "Upload e-Way Bill(s)"}
                                                </Button>
                                                {eWayBillUrl && (
                                                    <div className="grid grid-cols-1 gap-2 mt-2">
                                                        {eWayBillUrl.split(";").map((url, i) => (
                                                            <FileItem key={i} url={url} onRemove={() => handleRemoveFile("eway", url)} />
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                                    <div className="space-y-1">
                                        <Label>Rate (Rate)</Label>
                                        <Input type="number" value={manualUnitPrice} onChange={e => setManualUnitPrice(e.target.value)} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>GST %</Label>
                                        <Input type="number" value={manualGstRate} onChange={e => setManualGstRate(e.target.value)} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>UOM (from PO)</Label>
                                        <Input value={manualUom} disabled readOnly className="h-10 bg-muted/50" />
                                    </div>
                                    <div className="space-y-1">
                                        <div className="flex justify-between items-center">
                                            <Label>Qty</Label>
                                            {selectedLineItemId && (
                                                <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-100">
                                                    Pending: {getRealTimePending(selectedLineItemId)}
                                                </span>
                                            )}
                                        </div>
                                        <Input 
                                            type="number" 
                                            placeholder={selectedLineItemId ? `Max: ${getRealTimePending(selectedLineItemId)}` : ""}
                                            value={dispatchQty} 
                                            onChange={(e) => setDispatchQty(e.target.value)} 
                                        />
                                    </div>
                                </div>
                                <Button type="button" variant="outline" className="w-full border-dashed border-primary text-primary hover:bg-primary/5" onClick={addItemToDispatch}>
                                    <Plus className="h-4 w-4 mr-2" /> Add Item to this Dispatch
                                </Button>
                            </div>

                            {dispatchItems.length > 0 && (
                                <div className="space-y-3 pt-4 border-t border-border">
                                    <Label className="text-xs font-semibold text-primary uppercase">Items to Dispatch</Label>
                                    <div className="rounded-lg border border-border overflow-hidden">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-muted text-muted-foreground font-medium border-b border-border">
                                                <tr>
                                                    <th className="p-2">Item Name</th>
                                                    <th className="p-2 text-center">Dispatch Qty</th>
                                                    <th className="p-2 text-right">Total</th>
                                                    <th className="p-2"></th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {dispatchItems.map((item, idx) => (
                                                    <tr key={idx} className="border-b border-border/50">
                                                        <td className="p-2">
                                                            <div className="font-medium">{item.item}</div>
                                                        </td>
                                                        <td className="p-2 text-center font-semibold text-primary">{item.quantity} {item.uom}</td>
                                                        <td className="p-2 text-right font-bold">{inr(item.total_amount)}</td>
                                                        <td className="p-2">
                                                            <Button variant="ghost" size="sm" onClick={() => removeItemFromDispatch(idx)} className="h-6 w-6 p-0 text-destructive">
                                                                <X className="h-3 w-3" />
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDispatchOpen(false)}>Cancel</Button>
                        <Button onClick={handleQuickDispatch} className="bg-gradient-primary" disabled={createMutation.isPending}>Confirm Quick Dispatch</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* View Activity Dialog */}
            <Dialog open={!!viewSale} onOpenChange={(o) => !o && setViewSale(null)}>
                <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Sale Activity Log</DialogTitle></DialogHeader>
                    {viewSale && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3 text-sm">
                                <Field label="PO Number" value={viewSale.po_number} />
                                <Field label="Client" value={viewSale.client_name} />
                                <Field label="Items" value={viewSale.item} full />
                                <Field label="Invoice #" value={viewSale.invoice_number} />
                                <Field label="Dispatched Qty" value={`${viewSale.dispatched_qty} ${viewSale.uom || "Nos"}`} />
                                <Field label="Grand Total" value={inr(viewSale.grand_total)} />
                                <Field label="Payment Status" value={viewSale.payment_status} />
                                <Field label="Delivery Status" value={viewSale.delivery_status} />
                                <Field label="Dispatch From" value={viewSale.dispatch_from} full />
                                <Field label="Ship To" value={viewSale.ship_to} full />
                                <Field label="Bill To" value={viewSale.bill_to} full />
                                <Field label="Dispatched Through" value={viewSale.dispatched_through} full />
                                <Field label="e-Way Bill No." value={viewSale.e_way_bill_no} />
                            </div>
                            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
                                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Item Details</p>
                                <div className="rounded-md border border-border overflow-x-auto">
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
                                            {(viewSale.items || []).map((it, idx) => (
                                                <tr key={idx} className="border-b border-border/50">
                                                    <td className="p-2 font-medium">{it.item}</td>
                                                    <td className="p-2 text-center">{it.quantity} {it.uom}</td>
                                                    <td className="p-2 text-right">{inr(it.unit_price)}</td>
                                                    <td className="p-2 text-right">{inr(it.gst_amount)} ({it.gst_rate}%)</td>
                                                    <td className="p-2 text-right font-bold">{inr(it.total_amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        {/* Subtotal/GST/Grand Total below come straight from the
                                            API (single source of truth) — not recomputed here — so
                                            this Invoice Preview always matches every other view. */}
                                        <tfoot className="bg-muted/50 font-semibold">
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Subtotal:</td>
                                                <td className="p-2 text-right">{inr(viewSale.subtotal)}</td>
                                            </tr>
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Total GST:</td>
                                                <td className="p-2 text-right">{inr(viewSale.gst_amount)}</td>
                                            </tr>
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Freight:</td>
                                                <td className="p-2 text-right">
                                                    {inr(viewSale.freight)}
                                                    {Number(viewSale.freight || 0) > 0 && (
                                                        <span className="ml-1.5 text-xs font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                                            {viewSale.freight_gst_type || "Without GST"}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                            {Number(viewSale.discounting_charges || 0) > 0 && (
                                                <tr>
                                                    <td colSpan="4" className="p-2 text-right">Miscellaneous:</td>
                                                    <td className="p-2 text-right">
                                                        {inr(viewSale.discounting_charges)}
                                                        <span className="ml-1.5 text-xs font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                                            {viewSale.discounting_gst_type || "Without GST"}
                                                        </span>
                                                    </td>
                                                </tr>
                                            )}
                                            <tr className="text-primary bg-primary/5 text-sm">
                                                <td colSpan="4" className="p-2 text-right">Grand Total:</td>
                                                <td className="p-2 text-right">{inr(viewSale.grand_total)}</td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 text-sm">
                                <div className="space-y-1">
                                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Invoice Doc(s)</div>
                                    {viewSale.invoice_urls?.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2 mt-1">
                                            {viewSale.invoice_urls.map((url, i) => (
                                                <FileItem key={i} url={url} />
                                            ))}
                                        </div>
                                    ) : <span className="text-xs text-muted-foreground">—</span>}
                                </div>
                                <div className="space-y-1">
                                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">e-Way Bill Doc(s)</div>
                                    {viewSale.e_way_bill_urls?.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2 mt-1">
                                            {viewSale.e_way_bill_urls.map((url, i) => (
                                                <FileItem key={i} url={url} />
                                            ))}
                                        </div>
                                    ) : <span className="text-xs text-muted-foreground">—</span>}
                                </div>
                                <div className="space-y-1">
                                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Delivery Challan</div>
                                    {viewSale.delivery_challan_urls?.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2 mt-1">
                                            {viewSale.delivery_challan_urls.map((url, i) => (
                                                <FileItem key={i} url={url} />
                                            ))}
                                        </div>
                                    ) : <span className="text-xs text-muted-foreground">—</span>}
                                </div>

                                <Field label="HSN/SAC" value={viewSale.hsn_code} />
                                <Field label="Payment Terms" value={viewSale.payment_terms} full />
                            </div>
                            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                                <div className="flex items-center gap-2 text-sm font-semibold">
                                    <Clock className="h-4 w-4 text-accent" /> Activities
                                </div>
                                {(viewSale.activities || []).map((act, i) => (
                                    <div key={i} className="text-xs border-l-2 border-primary/40 pl-3 space-y-0.5">
                                        <div className="font-semibold text-foreground">{act.action}</div>
                                        <div className="text-muted-foreground">{act.note}</div>
                                        <div className="flex items-center gap-1 text-muted-foreground">
                                            <User className="h-3 w-3" />
                                            <span>{act.by || "—"}</span>
                                            <span>·</span>
                                            <span>{fmtDateTime(act.at)}</span>
                                        </div>
                                        <div><StatusBadge status={act.payment_status === "Paid" ? "Delivered" : act.payment_status === "Partial" ? "Partial" : "Pending"} label={act.payment_status} /></div>
                                    </div>
                                ))}
                                {(!viewSale.activities || viewSale.activities.length === 0) && (
                                    <p className="text-xs text-muted-foreground">No activities recorded.</p>
                                )}
                            </div>

                            {/* ── Credit Notes Section ──────────────────────────── */}
                            <SaleCreditNotesSection saleId={viewSale.id} />
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setViewSale(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Credit Note Details Dialog */}
            <Dialog open={!!viewCreditNotesModal} onOpenChange={(o) => !o && setViewCreditNotesModal(null)}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Receipt className="h-5 w-5 text-primary" />
                            Credit Note Details {viewCreditNotesModal?.cns?.[selectedCNIndex]?.cn_number ? `— ${viewCreditNotesModal.cns[selectedCNIndex].cn_number}` : ""}
                        </DialogTitle>
                    </DialogHeader>

                    {viewCreditNotesModal?.cns?.length > 1 && (
                        <div className="flex gap-2 border-b border-border pb-2.5 mb-2 overflow-x-auto">
                            {viewCreditNotesModal.cns.map((cn, idx) => (
                                <Button
                                    key={cn.id || idx}
                                    size="xs"
                                    variant={selectedCNIndex === idx ? "default" : "outline"}
                                    onClick={() => setSelectedCNIndex(idx)}
                                >
                                    {cn.cn_number || `CN #${idx + 1}`} ({inr(cn.total_amount)})
                                </Button>
                            ))}
                        </div>
                    )}

                    {viewCreditNotesModal?.cns?.[selectedCNIndex] && (
                        <CreditNoteView
                            cn={viewCreditNotesModal.cns[selectedCNIndex]}
                            onClose={() => setViewCreditNotesModal(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>

            {/* Search bar */}
            {sales.length > 1 && (
                <Card className="p-4 shadow-card">
                    <div className="flex items-center gap-3">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input className="pl-9" placeholder="Search by PO number, invoice, client, item, project..."
                                value={search} onChange={(e) => setSearch(e.target.value)} />
                        </div>
                        {filteredSales.length > 0 && (
                            <label className="flex items-center gap-2 text-sm text-muted-foreground shrink-0 cursor-pointer">
                                <Checkbox checked={allVisibleSelected} onCheckedChange={toggleSelectAll} aria-label="Select all" />
                                Select All
                            </label>
                        )}
                    </div>
                </Card>
            )}

            {/* Sales List */}
            {isLoading && sales.length === 0 ? (
                <Card className="p-12 text-center shadow-card"><p className="text-muted-foreground">Loading sales records...</p></Card>
            ) : filteredSales.length === 0 ? (
                <Card className="p-12 text-center shadow-card">
                    <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">
                        {sales.length === 0 ? <>No sales yet. Click <b>Add New Sale</b> to get started.</> : "No sales match your search."}
                    </p>
                </Card>
            ) : (
                <div className="space-y-4">
                    {(filteredSales || []).map((sale) => {
                        const po = (orders || []).find((o) => o.id === sale.po_id);
                        const currentPending = po ? pendingOnPO(po) : 0;
                        const totalDispatched = (sale.items || []).reduce((acc, it) => acc + (it.quantity || 0), 0) || 0;
                        // Subtotal/GST/Grand Total come straight from the API (single
                        // source of truth, computed once on the backend) — never
                        // recalculated here, so they always match every other view.
                        return (
                            <Card key={sale.id} className={`p-5 shadow-card space-y-4${sale.payment_note ? " bg-amber-50 dark:bg-amber-950/20" : ""}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <Checkbox checked={selectedIds.has(sale.id)} onCheckedChange={() => toggleSelectOne(sale.id)} aria-label={`Select sale ${sale.invoice_number || sale.po_number}`} />
                                        <div>
                                        <span className="font-semibold text-foreground">{sale.po_number}</span>
                                        <span className="ml-2 text-base font-bold text-foreground">— {sale.client_name}</span>
                                        {sale.invoice_number && (
                                            <span className="ml-2 text-sm bg-muted px-2.5 py-1 rounded inline-flex items-center gap-3">
                                                <span className="text-base font-bold text-foreground">{sale.invoice_number}</span>
                                                {sale.invoice_date && <span className="text-muted-foreground">{fmtDate(sale.invoice_date)}</span>}
                                            </span>
                                        )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <StatusBadge
                                            status={sale.payment_status === "Paid" ? "Delivered" : sale.payment_status === "Partial" ? "Partial" : "Pending"}
                                            label={sale.payment_status}
                                        />
                                        <StatusBadge
                                            status={
                                                (po?.all_dispatches_marked && po?.delivery_status === "Delivered") ? "Delivered" :
                                                (sale.delivery_status === "Delivered" || po?.delivery_status === "Partial") ? "Partial" :
                                                "Not Delivered"
                                            }
                                            label={
                                                (po?.all_dispatches_marked && po?.delivery_status === "Delivered") ? "Delivered" :
                                                sale.delivery_status === "Delivered" ? "Partially Delivered" :
                                                "Not Delivered"
                                            }
                                        />
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button onClick={() => setViewSale(sale)}
                                                    className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition-colors">
                                                    <Eye className="h-4 w-4" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>View Activity</p></TooltipContent>
                                        </Tooltip>

                                        {!isReadOnly && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button onClick={() => openEditSale(sale)}
                                                    className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition-colors text-blue-500">
                                                    <Pencil className="h-4 w-4" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>Edit Sale</p></TooltipContent>
                                        </Tooltip>
                                        )}

                                        <FilePopover
                                            urls={sale.invoice_url}
                                            icon={FileText}
                                            label="Invoice"
                                            saleId={sale.id}
                                            onUploadClick={() => {
                                                setUploadingSaleId(sale.id);
                                                document.getElementById("direct-invoice-upload").click();
                                            }}
                                        />

                                        {((Number(sale.grand_total) || 0) >= 50000 || sale.e_way_bill_url) && (
                                            <FilePopover
                                                urls={sale.e_way_bill_url}
                                                icon={Receipt}
                                                label="e-Way Bill"
                                                saleId={sale.id}
                                                onUploadClick={(Number(sale.grand_total) || 0) >= 50000 ? () => {
                                                    setUploadingSaleId(sale.id);
                                                    document.getElementById("direct-eway-upload").click();
                                                } : undefined}
                                            />
                                        )}

                                        <FilePopover
                                            urls={sale.delivery_challan_url}
                                            icon={FileText}
                                            label="Delivery Challan"
                                            saleId={sale.id}
                                            onUploadClick={() => {
                                                setMarkDeliveredTarget(sale);
                                                setDeliveryChallanUrl(sale.delivery_challan_url || "");
                                                setMarkDeliveredOpen(true);
                                            }}
                                            onDelete={handleDeleteChallan}
                                        />

                                        {!isReadOnly && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button onClick={() => setItemToDelete(sale.id)}
                                                    className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-destructive/10 text-destructive transition-colors">
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent><p>Delete Sale</p></TooltipContent>
                                        </Tooltip>
                                        )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-sm">
                                    {/* Items — expandable when more than one product */}
                                    {(() => {
                                        const items = sale.items || [];
                                        const isExpanded = expandedSales.has(sale.id);
                                        if (items.length <= 1) {
                                            return <Field label="Items" value={sale.item} full />;
                                        }
                                        return (
                                            <div className="col-span-2">
                                                <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">Items</div>
                                                {isExpanded ? (
                                                    <div>
                                                        <div className="space-y-0.5">
                                                            {items.map((it, idx) => (
                                                                <div key={idx} className="text-sm">
                                                                    <span className="font-medium text-foreground">{it.item}</span>
                                                                    <span className="text-muted-foreground ml-2">— {it.quantity} {it.uom}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <button onClick={() => toggleExpanded(sale.id)} className="flex items-center gap-1 text-xs text-primary mt-1.5 hover:underline">
                                                            <ChevronUp className="h-3 w-3" /> Show less
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-medium text-foreground">{items[0].item}</span>
                                                        <button onClick={() => toggleExpanded(sale.id)} className="flex items-center gap-1 text-xs text-primary hover:underline shrink-0">
                                                            <ChevronDown className="h-3 w-3" /> and {items.length - 1} more
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                    {(() => {
                                        const activeCNs = getMatchingCreditNotes(sale).filter((cn) => cn.status !== "Cancelled" && !cn.is_deleted);
                                        const cnTotal = activeCNs.reduce((s, cn) => s + Number(cn.total_amount || 0), 0);
                                        const cnTaxable = activeCNs.reduce((s, cn) => s + Number(cn.taxable_amount || 0), 0);
                                        const cnGst = activeCNs.reduce((s, cn) => s + Number(cn.gst_amount || 0), 0);
                                        const cnQty = activeCNs.reduce((s, cn) => s + (cn.items || []).reduce((qs, it) => qs + Math.abs(Number(it.credit_qty || 0)), 0), 0);
                                        const netQty = Math.max(0, Number(sale.dispatched_qty || 0) - cnQty);
                                        const netTotal = Math.max(0, Number(sale.grand_total || 0) - cnTotal);
                                        const netSubtotal = Math.max(0, Number(sale.subtotal || 0) - cnTaxable);
                                        const netGst = Math.max(0, Number(sale.gst_amount || 0) - cnGst);
                                        return (
                                            <>
                                                <Field label="Dispatched Qty" value={`${netQty} ${sale.uom || "Nos"}`} />
                                                <Field label="Project" value={sale.project} />
                                                <Field label="Total Docs" value={`${(sale.invoice_url?.split(";")?.filter(Boolean)?.length || 0) + (sale.e_way_bill_url?.split(";")?.filter(Boolean)?.length || 0) + (sale.delivery_challan_url?.split(";")?.filter(Boolean)?.length || 0)} File(s)`} />
                                                <Field
                                                    label="Invoice Total"
                                                    value={
                                                        activeCNs.length > 0 ? (
                                                            <div>
                                                                <div>{inr(netTotal)}</div>
                                                                <div className="text-[10px] font-medium text-red-500 leading-tight">
                                                                    Credit Note (-{inr(cnTotal)})
                                                                </div>
                                                            </div>
                                                        ) : inr(sale.grand_total)
                                                    }
                                                />
                                                <Field label="Subtotal" value={inr(netSubtotal)} />
                                                <Field label="Total GST" value={inr(netGst)} />
                                            </>
                                        );
                                    })()}
                                    <Field label="Freight" value={inr(sale.freight)} />
                                    <Field label="Miscellaneous" value={inr(sale.discounting_charges || 0)} />
                                    <Field label="Dispatched Through" value={sale.dispatched_through} />
                                    <Field label="HSN/SAC" value={sale.hsn_code} />

                                </div>

                                <div className="flex flex-wrap gap-6 text-xs border-t border-border pt-3">
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Created By</div>
                                        <div className="font-semibold text-foreground">{sale.created_by || "—"}</div>
                                        <div className="text-muted-foreground">{fmtDateTime(sale.created_at)}</div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Last Updated By</div>
                                        <div className="font-semibold text-foreground">{sale.updated_by || "—"}</div>
                                        <div className="text-muted-foreground">{fmtDateTime(sale.updated_at)}</div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    
                                    
                                    <Button size="xs" variant="outline" className="border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => downloadInvoiceDocument(sale.id)}>
                                        <Download className="h-3 w-3 mr-1" /> Download Invoice
                                    </Button>
                                    {((Number(sale.grand_total) || 0) >= 50000 || sale.e_way_bill_url) && (
                                        <Button
                                            size="xs"
                                            variant="outline"
                                            onClick={() => {
                                                if (sale.e_way_bill_url) {
                                                    window.open(resolveFileUrl(sale.e_way_bill_url), "_blank");
                                                } else if ((Number(sale.grand_total) || 0) >= 50000) {
                                                    setUploadingSaleId(sale.id);
                                                    document.getElementById("direct-eway-upload").click();
                                                }
                                            }}
                                            className="border-slate-900 text-slate-900 hover:bg-slate-50"
                                        >
                                            <Receipt className="h-3 w-3 mr-1" />
                                            {sale.e_way_bill_url ? "View e-Way Bill" : "Upload e-Way Bill"}
                                        </Button>
                                    )}
                                    {(() => {
                                        // 1. Helper to verify if a sale has a valid challan document
                                        const hasValidChallan = (url) => {
                                            if (!url) return false;
                                            return url.split(";").filter(u => u && u.trim() !== "").length > 0;
                                        };

                                        const currentSaleHasChallan = hasValidChallan(sale.delivery_challan_url);

                                        // 2. Final decision for the button color
                                        let finalBtnClass = "bg-red-600 border-red-600 text-white hover:bg-red-700"; // Default: Red (No challan)

                                        if (currentSaleHasChallan) {
                                            finalBtnClass = "bg-green-600 border-green-600 text-white hover:bg-green-700"; // Green: Challan uploaded
                                        }

                                        return (
                                            <Button
                                                size="xs"
                                                className={finalBtnClass}
                                                onClick={() => {
                                                    setMarkDeliveredTarget(sale);
                                                    setDeliveryChallanUrl(sale.delivery_challan_url || "");
                                                    setMarkDeliveredOpen(true);
                                                }}
                                            >
                                                <CheckCircle className="h-3 w-3 mr-1" /> Mark Delivered
                                            </Button>
                                        );
                                    })()}
                                    {PAYMENT_STATUS.filter((s) => s !== sale.payment_status).map((s) => (
                                        <Button key={s} size="xs" variant="outline" className="border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => handlePaymentUpdate(sale.id, s)}>
                                            <CreditCard className="h-3 w-3 mr-1" /> Mark {s}
                                        </Button>
                                    ))}
                                    {!isReadOnly && (
                                        <Button
                                            size="xs"
                                            variant="outline"
                                            className="border-slate-900 text-slate-900 hover:bg-slate-50"
                                            onClick={() => setCreditNoteTargetSale(sale)}
                                        >
                                            <FileText className="h-3 w-3 mr-1" /> Credit Note
                                        </Button>
                                    )}
                                    {(() => {
                                        const matchingCNs = getMatchingCreditNotes(sale);
                                        if (matchingCNs.length === 0) return null;
                                        const cnNums = matchingCNs.map((c) => c.cn_number).filter(Boolean).join(", ");
                                        return (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSelectedCNIndex(0);
                                                    setViewCreditNotesModal({ cns: matchingCNs, sale });
                                                }}
                                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded text-[11px] font-semibold bg-[#800000] text-white select-none shadow-xs hover:bg-[#6b0000] active:scale-[0.98] transition-all cursor-pointer"
                                                title={cnNums ? `Credit Note Issued: ${cnNums} (Click to view details)` : "Credit Note Issued (Click to view details)"}
                                            >
                                                <Receipt className="h-3 w-3 shrink-0" />
                                                Credit Note Issued
                                            </button>
                                        );
                                    })()}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* Delete Confirmation Dialog */}
            <Dialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader><DialogTitle>Confirm Deletion</DialogTitle></DialogHeader>
                    <div className="py-4">
                        <p className="text-sm text-muted-foreground">Are you sure you want to delete this sale? This action cannot be undone.</p>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setItemToDelete(null)}>Cancel</Button>
                        <Button variant="destructive" onClick={confirmDeleteSale} disabled={deleteMutation.isPending}>Delete</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={bulkDeleteConfirmOpen} onOpenChange={setBulkDeleteConfirmOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader><DialogTitle>Confirm Bulk Deletion</DialogTitle></DialogHeader>
                    <div className="py-4">
                        <p className="text-sm text-muted-foreground">
                            Delete {selectedIds.size} selected sale{selectedIds.size === 1 ? "" : "s"}? This action cannot be undone.
                        </p>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setBulkDeleteConfirmOpen(false)}>Cancel</Button>
                        <Button
                            variant="destructive"
                            disabled={bulkDeleteMutation.isPending}
                            onClick={() => { bulkDeleteMutation.mutate(Array.from(selectedIds)); setBulkDeleteConfirmOpen(false); }}
                        >
                            Delete Selected
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Mark Delivered Confirmation Dialog */}
            <Dialog open={markDeliveredOpen} onOpenChange={(open) => !open && setMarkDeliveredOpen(false)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader><DialogTitle>Mark as Delivered</DialogTitle></DialogHeader>
                    <div className="space-y-4 py-4">
                        {markDeliveredTarget?.delivery_challan_url ? (
                            <>
                                <div className="flex items-center gap-2 p-3 rounded-lg bg-green-50 border border-green-200">
                                    <CheckCircle className="h-5 w-5 text-green-600 shrink-0" />
                                    <div>
                                        <p className="text-sm font-medium text-green-800">Delivery Challan Already Uploaded</p>
                                        <p className="text-xs text-green-600 mt-0.5">1 Sale = 1 Delivery Challan. Duplicate upload not allowed.</p>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label>Uploaded Challan Document(s) <span className="ml-1 text-green-600">({markDeliveredTarget.delivery_challan_url.split(";").filter(Boolean).length})</span></Label>
                                    <div className="grid grid-cols-1 gap-2">
                                        {markDeliveredTarget.delivery_challan_url.split(";").filter(Boolean).map((url, i) => (
                                            <FileItem key={i} url={url} />
                                        ))}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="text-sm text-muted-foreground">Upload the delivery challan document to mark this sale as Delivered.</p>
                                <div className="space-y-2">
                                    <Label>Delivery Challan Document(s) * {deliveryChallanUrl && <span className="ml-1 text-primary">({deliveryChallanUrl.split(";").filter(Boolean).length})</span>}</Label>
                                    <div className="space-y-2">
                                        <Input type="file" multiple className="hidden" id="challan-file-upload" onChange={handleDeliveryChallanUpload} accept=".pdf,.jpg,.jpeg,.png" />
                                        <Button type="button" variant="outline" className="w-full border-slate-900 text-slate-900 hover:bg-slate-50" onClick={() => document.getElementById("challan-file-upload").click()}>
                                            <FileText className={`h-4 w-4 mr-2 ${deliveryChallanUrl ? "text-green-500" : "text-red-500"}`} />
                                            {deliveryChallanUrl ? `${deliveryChallanUrl.split(";").filter(Boolean).length} File(s) Uploaded` : "Upload Challan(s)"}
                                        </Button>
                                        {deliveryChallanUrl && (
                                            <div className="grid grid-cols-1 gap-2 mt-2">
                                                {deliveryChallanUrl.split(";").map((url, i) => (
                                                    <FileItem key={i} url={url} onRemove={() => handleRemoveFile("challan", url)} />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setMarkDeliveredOpen(false)}>Cancel</Button>
                        <Button onClick={handleMarkDelivered} className="bg-gradient-primary" disabled={!deliveryChallanUrl || updateMutation.isPending}>Mark Delivered</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <input
                type="file"
                id="direct-invoice-upload"
                className="hidden"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => handleDirectInvoiceUpload(e, uploadingSaleId)}
            />
            <input
                type="file"
                id="direct-eway-upload"
                className="hidden"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={async (e) => {
                    const file = e.target.files[0];
                    if (!file || !uploadingSaleId) return;
                    const target = sales.find(s => s.id === uploadingSaleId);
                    if (target && (Number(target.grand_total) || 0) < 50000) {
                        toast.error("E-Way Bill is not applicable for invoice amount below ₹50,000.");
                        setUploadingSaleId(null);
                        return;
                    }
                    const tid = toast.loading("Uploading e-way bill...");
                    try {
                        const data = await uploadInvoiceFile(file);
                        await updateMutation.mutateAsync({
                            id: uploadingSaleId,
                            body: { e_way_bill_url: data.file_url, updated_by: getCurrentUser() }
                        });
                        toast.success("e-Way bill updated", { id: tid });
                        setUploadingSaleId(null);
                    } catch (err) {
                        toast.error("Upload failed: " + err.message, { id: tid });
                    }
                }}
            />
            {/* Sales Import Dialog */}
            <Dialog open={salesImportOpen} onOpenChange={(o) => { setSalesImportOpen(o); if (!o) { setSalesImportFile(null); setSalesImportResult(null); } }}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Upload className="h-5 w-5 text-blue-600" /> Import Sales
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <p className="text-sm text-muted-foreground">
                            Upload an Excel (.xlsx) file exported from this system. All Sales fields will be auto-populated including Invoice Number, E-Way Bill, dispatch info, and items.
                        </p>
                        <div className="space-y-2">
                            <Label>Select File (.xlsx or .csv)</Label>
                            <div
                                className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors"
                                onClick={() => salesImportRef.current?.click()}
                            >
                                {salesImportFile ? (
                                    <div className="flex items-center justify-center gap-2 text-sm text-green-700">
                                        <FileText className="h-4 w-4" />
                                        <span className="font-medium">{salesImportFile.name}</span>
                                        <span className="text-muted-foreground">({(salesImportFile.size / 1024).toFixed(1)} KB)</span>
                                    </div>
                                ) : (
                                    <div className="text-muted-foreground text-sm">
                                        <UploadCloud className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                                        Click to choose or drop a file here
                                    </div>
                                )}
                            </div>
                            <input
                                ref={salesImportRef}
                                type="file"
                                className="hidden"
                                accept=".xlsx,.csv,.json"
                                onChange={(e) => { setSalesImportFile(e.target.files[0] || null); setSalesImportResult(null); }}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>If Invoice Number already exists</Label>
                            <Select value={salesImportConflict} onValueChange={setSalesImportConflict}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="skip">Skip — keep existing record (safe)</SelectItem>
                                    <SelectItem value="update">Update — overwrite payment / dispatch fields</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {salesImportResult && (
                            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-1">
                                <div className="font-semibold text-foreground mb-2">Import Results</div>
                                <div className="flex gap-4 flex-wrap">
                                    <span className="text-green-700">Created: <strong>{salesImportResult.created}</strong></span>
                                    <span className="text-blue-700">Updated: <strong>{salesImportResult.updated}</strong></span>
                                    <span className="text-orange-600">Skipped: <strong>{salesImportResult.skipped}</strong></span>
                                </div>
                                {salesImportResult.errors?.length > 0 && (
                                    <div className="mt-2">
                                        <div className="text-destructive font-medium text-xs mb-1">Errors ({salesImportResult.errors.length}):</div>
                                        <ul className="space-y-0.5 max-h-28 overflow-y-auto">
                                            {salesImportResult.errors.map((e, i) => (
                                                <li key={i} className="text-destructive text-xs">• {e}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSalesImportOpen(false)}>Close</Button>
                        <Button
                            onClick={handleSalesImport}
                            disabled={!salesImportFile || salesImporting}
                            className="bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            {salesImporting ? "Importing…" : "Import"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={!!creditNoteTargetSale} onOpenChange={(o) => !o && setCreditNoteTargetSale(null)}>
                <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>New Purchase Order Credit Note</DialogTitle>
                    </DialogHeader>
                    {creditNoteTargetSale && (
                        <CreditNoteForm
                            saleType="PO"
                            initialSaleId={creditNoteTargetSale.id}
                            onClose={() => setCreditNoteTargetSale(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </div>
        </TooltipProvider>
    );
};

const Field = ({ label, value, full }) => (
    <div className={full ? "col-span-2" : ""}>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="font-medium text-foreground break-words">{value ?? "—"}</div>
    </div>
);

// -- Sale Credit Notes Section (shown inside sale view dialog)
const SaleCreditNotesSection = ({ saleId }) => {
    const { data: cns = [], isLoading } = useQuery({
        queryKey: ["credit-notes-by-sale", saleId],
        queryFn: () => fetchCreditNotesBySale(saleId),
        enabled: !!saleId,
    });

    return (
        <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Receipt className="h-4 w-4 text-primary" />
                    Credit Notes
                    {cns.length > 0 && (
                        <span className="ml-1 text-xs font-normal text-muted-foreground">({cns.length})</span>
                    )}
                </h4>
                <a href="/credit-notes" className="text-xs text-primary hover:underline font-medium">
                    + Add / View All
                </a>
            </div>
            {isLoading ? (
                <p className="text-xs text-muted-foreground">Loading credit notes...</p>
            ) : cns.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">No credit notes for this sale.</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                        <thead className="bg-muted/50">
                            <tr>
                                {["CN No.", "Date", "Reason", "Amount", "Status"].map(h => (
                                    <th key={h} className="px-3 py-1.5 text-left font-medium text-muted-foreground">{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {cns.map(cn => (
                                <tr key={cn.id} className="border-t border-border">
                                    <td className="px-3 py-1.5 font-mono font-semibold text-primary">{cn.cn_number}</td>
                                    <td className="px-3 py-1.5 text-muted-foreground">{fmtDate(cn.cn_date)}</td>
                                    <td className="px-3 py-1.5">{cn.reason}</td>
                                    <td className="px-3 py-1.5 font-semibold">{inr(cn.total_amount)}</td>
                                    <td className="px-3 py-1.5">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${cn.status === "Issued" ? "bg-green-100 text-green-700 border-green-200" : "bg-red-100 text-red-700 border-red-200"}`}>
                                            {cn.status}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default SalesInvoice;
