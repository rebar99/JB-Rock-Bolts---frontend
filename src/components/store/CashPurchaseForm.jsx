import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertTriangle,
    ArrowLeft,
    Banknote,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock,
    FileText,
    Plus,
    Save,
    Search,
    Trash2,
    Upload,
    UserCheck,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    createStoreCashPurchase,
    fetchItemMasterList,
    fetchStoreInventory,
    fetchStoreVendors,
    fetchUomOptions,
    resolveFileUrl,
    updateStoreCashPurchase,
    uploadStoreMaterialReceiptBill,
} from "@/lib/api";
import { toast } from "sonner";

const CASH_PURCHASE_LIMIT = 10000;
const today = () => new Date().toISOString().slice(0, 10);
const money = (value) =>
    `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const inputCls =
    "mt-1.5 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";
const Field = ({ label, children }) => (
    <div className="block text-sm font-medium text-slate-700">
        <span>{label}</span>
        {children}
    </div>
);

const PAYMENT_TERM_PRESETS = [
    { label: "Cash / Immediate", value: "Cash / Immediate" },
    { label: "Advance", value: "Advance" },
    { label: "7 Days", value: "7 Days" },
    { label: "15 Days", value: "15 Days" },
    { label: "30 Days", value: "30 Days" },
    { label: "45 Days", value: "45 Days" },
    { label: "60 Days", value: "60 Days" },
];

function parsePaymentTermsDays(terms) {
    if (!terms) return null;
    const t = String(terms).trim().toLowerCase();
    if (t.includes("cash") || t.includes("advance") || t.includes("dispatch") || t.includes("immediate")) return 0;
    const rangeMatch = t.match(/(\d+)\s*(?:to|-)\s*(\d+)\s*day/);
    if (rangeMatch) return parseInt(rangeMatch[2], 10);
    const dayMatch = t.match(/(\d+)\s*day/);
    if (dayMatch) return parseInt(dayMatch[1], 10);
    const nums = t.match(/\d+/g);
    if (nums && nums.length > 0) return parseInt(nums[nums.length - 1], 10);
    return null;
}

function calcDueDate(invDate, terms) {
    if (!invDate) return "";
    const days = parsePaymentTermsDays(terms);
    if (days === null) return "";
    const d = new Date(invDate);
    if (isNaN(d)) return "";
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

const emptyLine = () => ({
    group_name: "",
    inventory_item_id: "",
    item_description: "",
    uom: "Nos",
    received_quantity: "",
    unit_rate: "",
    gst_rate: "0",
    freight_amount: "0",
});

function GroupItemPicker({ disabled, vendorSelected = true, groupedInventory = [], selectedId, selectedGroup, fallbackText, onSelect }) {
    const [open, setOpen] = useState(false);
    const [activeGroup, setActiveGroup] = useState(selectedGroup || "");
    const [searchQuery, setSearchQuery] = useState("");
    const [pos, setPos] = useState({ top: 0, left: 0 });
    const btnRef = useRef(null);
    const isDisabled = disabled || !vendorSelected;

    useEffect(() => {
        if (!vendorSelected && open) {
            setOpen(false);
        }
    }, [vendorSelected, open]);

    const filteredGroups = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return groupedInventory;
        return groupedInventory
            .map((g) => {
                const groupMatches = g.groupName.toLowerCase().includes(q);
                const matchingItems = groupMatches
                    ? g.items
                    : g.items.filter((it) => it.itemName.toLowerCase().includes(q));
                if (!groupMatches && matchingItems.length === 0) return null;
                return { ...g, items: matchingItems };
            })
            .filter(Boolean);
    }, [groupedInventory, searchQuery]);

    useEffect(() => {
        if (open) {
            setSearchQuery("");
            const initialGroup = selectedGroup || groupedInventory[0]?.groupName || "";
            setActiveGroup(initialGroup);
            if (btnRef.current) {
                const rect = btnRef.current.getBoundingClientRect();
                setPos({
                    top: Math.min(rect.bottom + 4, window.innerHeight - 360),
                    left: Math.min(rect.left, window.innerWidth - 520),
                });
            }
        }
    }, [open, selectedGroup, groupedInventory]);

    useEffect(() => {
        if (filteredGroups.length > 0 && !filteredGroups.some((g) => g.groupName === activeGroup)) {
            setActiveGroup(filteredGroups[0].groupName);
        }
    }, [filteredGroups, activeGroup]);

    const selectedItem = useMemo(() => {
        if (!selectedId && !fallbackText) return null;
        for (const g of groupedInventory) {
            const found = g.items.find((it) =>
                selectedId ? String(it.id) === String(selectedId) : it.label === fallbackText
            );
            if (found) return found;
        }
        return null;
    }, [groupedInventory, selectedId, fallbackText]);

    const activeGroupObj = useMemo(
        () => filteredGroups.find((g) => g.groupName === activeGroup) || filteredGroups[0] || null,
        [filteredGroups, activeGroup]
    );

    const displayLabel = selectedItem
        ? selectedItem.itemName
        : fallbackText
            ? fallbackText.split(" — ").slice(-1)[0]
            : vendorSelected
                ? "Select Group & Item"
                : "Select Vendor Name first";

    return (
        <div className="relative">
            <button
                ref={btnRef}
                type="button"
                disabled={isDisabled}
                onClick={() => !isDisabled && setOpen((prev) => !prev)}
                className={`flex h-9 w-full items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 text-left text-sm outline-none transition focus:border-cyan-500 ${
                    isDisabled ? "cursor-not-allowed opacity-60" : "hover:border-slate-300"
                }`}
            >
                <span className={`truncate ${selectedItem || fallbackText ? "font-medium text-slate-900" : "text-slate-400"}`}>
                    {displayLabel}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>

            {open && vendorSelected && (
                <>
                    <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
                    <div
                        style={{ top: `${Math.max(8, pos.top)}px`, left: `${Math.max(8, pos.left)}px` }}
                        className="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
                    >
                        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search group or item..."
                                className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
                                autoFocus
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    className="text-slate-400 hover:text-slate-600"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                        <div className="flex">
                            {/* Left panel: Groups only */}
                            <div className="max-h-72 w-56 overflow-y-auto bg-white p-1.5">
                                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Groups ({filteredGroups.length})
                                </div>
                                {filteredGroups.length ? (
                                    filteredGroups.map((g) => {
                                        const isActive = g.groupName === (activeGroupObj?.groupName || activeGroup);
                                        return (
                                            <button
                                                key={g.groupName}
                                                type="button"
                                                onClick={() => setActiveGroup(g.groupName)}
                                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                                                    isActive
                                                        ? "bg-cyan-600 text-white"
                                                        : "text-slate-700 hover:bg-slate-100"
                                                }`}
                                            >
                                                <span className="truncate">{g.groupName}</span>
                                                <ChevronRight className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-white" : "text-slate-400"}`} />
                                            </button>
                                        );
                                    })
                                ) : (
                                    <p className="px-2.5 py-4 text-xs text-muted-foreground">No groups or items found.</p>
                                )}
                            </div>

                            {/* Right panel: Items of the clicked group */}
                            {activeGroupObj && (
                                <div className="max-h-72 w-64 overflow-y-auto border-l border-slate-200 bg-slate-50/60 p-1.5">
                                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-700 truncate">
                                        {activeGroupObj.groupName} ({activeGroupObj.items.length})
                                    </div>
                                    {activeGroupObj.items.map((opt) => {
                                        const isSelected = selectedId
                                            ? String(opt.id) === String(selectedId)
                                            : Boolean(fallbackText && opt.label === fallbackText);
                                        return (
                                            <button
                                                key={opt.key || `${activeGroupObj.groupName}::${opt.itemName}`}
                                                type="button"
                                                onClick={() => {
                                                    onSelect(activeGroupObj.groupName, opt);
                                                    setOpen(false);
                                                }}
                                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                                                    isSelected
                                                        ? "bg-cyan-100 font-bold text-cyan-900"
                                                        : "text-slate-800 hover:bg-white hover:shadow-2xs"
                                                }`}
                                            >
                                                <span className="truncate">{opt.itemName}</span>
                                                <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                                    {opt.uom}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export default function CashPurchaseForm({ admin = false, editingReceipt = null, onCancel, onSaved }) {
    const client = useQueryClient();

    const { data: allVendors = [] } = useQuery({
        queryKey: ["store-vendors"],
        queryFn: fetchStoreVendors,
    });
    const vendors = useMemo(
        () => (allVendors || []).filter((v) => v.vendor_type === "cash_purchase" && (v.status || "Active") === "Active"),
        [allVendors]
    );

    const { data: inventory = [] } = useQuery({
        queryKey: ["store-inventory"],
        queryFn: fetchStoreInventory,
    });

    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
    });

    const { data: uomOptions = [] } = useQuery({
        queryKey: ["uom", "STORE"],
        queryFn: () => fetchUomOptions("STORE"),
    });

    const uomList = useMemo(() => {
        const names = (uomOptions || []).map((u) => u.name).filter(Boolean);
        return names.length > 0 ? names : ["Nos", "Kg", "Mtr", "Pcs", "Set", "Ltr", "Box", "Roll", "Pair"];
    }, [uomOptions]);

    const [vendorName, setVendorName] = useState("");
    const [vendorGst, setVendorGst] = useState("");
    const [challanNumber, setChallanNumber] = useState("");
    const [invoiceNumber, setInvoiceNumber] = useState("");
    const [invoiceDate, setInvoiceDate] = useState(today());
    const [paymentTerms, setPaymentTerms] = useState("Cash / Immediate");
    const [paymentDueDate, setPaymentDueDate] = useState(today());
    const [dueDateManuallyEdited, setDueDateManuallyEdited] = useState(false);

    const selectedVendor = useMemo(() => {
        const q = vendorName.trim().toLowerCase();
        if (!q) return null;
        return vendors.find((v) => (v.vendor_name || "").trim().toLowerCase() === q) || null;
    }, [vendors, vendorName]);

    const groupedInventory = useMemo(() => {
        if (!vendorName.trim()) return [];

        const allowedGroups =
            selectedVendor && Array.isArray(selectedVendor.items_supplied) && selectedVendor.items_supplied.length > 0
                ? new Set(selectedVendor.items_supplied.map((g) => String(g || "").trim().toLowerCase()).filter(Boolean))
                : null;

        // Index existing inventory items by (groupName.lower, itemName.lower)
        const invByKey = new Map();
        (inventory || []).forEach((it) => {
            const gName = (it.name || "").trim() || "Uncategorized";
            const iName = (it.stock_item || "").trim() || gName;
            invByKey.set(`${gName.toLowerCase()}::${iName.toLowerCase()}`, it);
        });

        const groupsMap = new Map();
        const seenItemKeys = new Set();

        const addEntry = (groupName, itemName, uom, invItem) => {
            if (allowedGroups && !allowedGroups.has(groupName.toLowerCase())) {
                return;
            }
            const dedupeKey = `${groupName.toLowerCase()}::${itemName.toLowerCase()}`;
            if (seenItemKeys.has(dedupeKey)) return;
            seenItemKeys.add(dedupeKey);

            const entry = {
                key: dedupeKey,
                id: invItem ? invItem.id : "",
                groupName,
                itemName,
                label: itemName && itemName !== groupName ? `${groupName} — ${itemName}` : groupName,
                uom: uom || (invItem ? invItem.uom : null) || "Nos",
                available: invItem ? Number(invItem.available_quantity ?? invItem.quantity ?? 0) : 0,
            };
            if (!groupsMap.has(groupName)) {
                groupsMap.set(groupName, []);
            }
            groupsMap.get(groupName).push(entry);
        };

        // 1. Add all items from Store Item Master (ensures ALL items of the group appear)
        (itemMasterList || []).forEach((grp) => {
            const groupName = (grp.name || "").trim();
            if (!groupName) return;
            const sizes = Array.isArray(grp.sizes) ? grp.sizes : [];
            sizes.forEach((sz) => {
                const itemName = (typeof sz === "string" ? sz : sz?.size || "").trim();
                if (!itemName) return;
                const uom = (typeof sz === "object" && sz?.uom) ? sz.uom : "Nos";
                const invMatch = invByKey.get(`${groupName.toLowerCase()}::${itemName.toLowerCase()}`);
                addEntry(groupName, itemName, uom, invMatch);
            });
        });

        // 2. Also include any inventory items not in Item Master
        (inventory || []).forEach((it) => {
            const groupName = (it.name || "").trim() || "Uncategorized";
            const itemName = (it.stock_item || "").trim() || groupName;
            addEntry(groupName, itemName, it.uom || "Nos", it);
        });

        return Array.from(groupsMap.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([groupName, items]) => ({
                groupName,
                items: items.sort((a, b) => a.itemName.localeCompare(b.itemName)),
            }));
    }, [inventory, itemMasterList, selectedVendor, vendorName]);

    const inventoryOptions = useMemo(
        () => groupedInventory.flatMap((g) => g.items),
        [groupedInventory]
    );

    const [bill, setBill] = useState(null);
    const [existingBillUrl, setExistingBillUrl] = useState(null);
    const [billError, setBillError] = useState("");

    const [paymentRespStatus, setPaymentRespStatus] = useState("Payment To Be Done");
    const [paymentDoneBy, setPaymentDoneBy] = useState("");
    const [paymentResponsiblePerson, setPaymentResponsiblePerson] = useState("");
    const [remarks, setRemarks] = useState("");

    const [lines, setLines] = useState([emptyLine()]);

    useEffect(() => {
        if (editingReceipt) {
            setVendorName(editingReceipt.vendor_name || "");
            setVendorGst(editingReceipt.vendor_gst || "");
            setChallanNumber(editingReceipt.challan_number || "");
            setInvoiceNumber(editingReceipt.invoice_number || "");
            setInvoiceDate(editingReceipt.invoice_date || today());
            setPaymentTerms(editingReceipt.payment_terms || "Cash / Immediate");
            setPaymentDueDate(editingReceipt.payment_due_date || editingReceipt.invoice_date || today());
            setDueDateManuallyEdited(true);
            setExistingBillUrl(editingReceipt.bill_file_url || null);
            setBill(null);
            setPaymentRespStatus(
                editingReceipt.payment_responsibility_status ||
                    (editingReceipt.payment_status === "Paid" ? "Payment Done" : "Payment To Be Done")
            );
            setPaymentDoneBy(editingReceipt.payment_done_by || "");
            setPaymentResponsiblePerson(editingReceipt.payment_responsible_person || "");
            setRemarks(editingReceipt.remarks || "");
            setLines(
                (editingReceipt.lines || []).length
                    ? editingReceipt.lines.map((l) => {
                          const matched = inventory.find((it) => String(it.id) === String(l.inventory_item_id));
                          return {
                              group_name: matched ? (matched.name || "").trim() : "",
                              inventory_item_id: l.inventory_item_id ? String(l.inventory_item_id) : "",
                              item_description: l.item_description || "",
                              uom: l.uom || "Nos",
                              received_quantity: String(l.received_quantity ?? ""),
                              unit_rate: String(l.unit_rate ?? ""),
                              gst_rate: String(l.gst_rate ?? 0),
                              freight_amount: String(l.freight_amount ?? 0),
                          };
                      })
                    : [emptyLine()]
            );
        } else {
            setVendorName("");
            setVendorGst("");
            setChallanNumber("");
            setInvoiceNumber("");
            setInvoiceDate(today());
            setPaymentTerms("Cash / Immediate");
            setPaymentDueDate(today());
            setDueDateManuallyEdited(false);
            setExistingBillUrl(null);
            setBill(null);
            setPaymentRespStatus("Payment To Be Done");
            setPaymentDoneBy("");
            setPaymentResponsiblePerson("");
            setRemarks("");
            setLines([emptyLine()]);
        }
    }, [editingReceipt]);

    useEffect(() => {
        if (!dueDateManuallyEdited) {
            const auto = calcDueDate(invoiceDate, paymentTerms);
            if (auto) setPaymentDueDate(auto);
        }
    }, [invoiceDate, paymentTerms, dueDateManuallyEdited]);

    const handleVendorChange = (val) => {
        setVendorName(val);
        const match = (vendors || []).find(
            (v) => (v.vendor_name || "").trim().toLowerCase() === val.trim().toLowerCase()
        );
        setVendorGst(match?.vendor_gst || "");
    };

    const handleBillChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) {
            setBill(null);
            setBillError("");
            return;
        }
        if (file.size > 200 * 1024) {
            setBill(null);
            setBillError("Max file size allowed is 200 KB.");
            toast.error("Max file size allowed is 200 KB.");
            e.target.value = "";
            return;
        }
        setBillError("");
        setBill(file);
    };

    const handleSelectGroup = (idx, groupName) => {
        setLines((cur) =>
            cur.map((l, i) =>
                i === idx
                    ? {
                          ...l,
                          group_name: groupName,
                          inventory_item_id: "",
                          item_description: "",
                          uom: "Nos",
                      }
                    : l
            )
        );
    };

    const handleSelectItem = (idx, invIdStr) => {
        if (!invIdStr) {
            setLines((cur) =>
                cur.map((l, i) => (i === idx ? { ...l, inventory_item_id: "", item_description: "", uom: "Nos" } : l))
            );
            return;
        }
        const opt = inventoryOptions.find((o) => String(o.id) === String(invIdStr));
        if (!opt) return;
        setLines((cur) =>
            cur.map((l, i) =>
                i === idx
                    ? {
                          ...l,
                          inventory_item_id: String(opt.id),
                          item_description: opt.label,
                          uom: opt.uom || "Nos",
                      }
                    : l
            )
        );
    };

    const updateLineField = (idx, field, val) => {
        setLines((cur) => cur.map((l, i) => (i === idx ? { ...l, [field]: val } : l)));
    };

    const addLine = () => setLines((cur) => [...cur, emptyLine()]);
    const removeLine = (idx) => {
        if (lines.length <= 1) return;
        setLines((cur) => cur.filter((_, i) => i !== idx));
    };

    const computedRows = useMemo(() => {
        return lines.map((l) => {
            const qty = Math.max(0, Number(l.received_quantity || 0));
            const rate = Math.max(0, Number(l.unit_rate || 0));
            const gstPct = Math.max(0, Number(l.gst_rate || 0));
            const freight = Math.max(0, Number(l.freight_amount || 0));
            const amount = Math.round(qty * rate * 100) / 100;
            const gstAmount = Math.round(((amount + freight) * gstPct) / 100 * 100) / 100;
            const total = Math.round((amount + freight + gstAmount) * 100) / 100;
            return { ...l, qty, rate, gstPct, freight, amount, gstAmount, total };
        });
    }, [lines]);

    const totals = useMemo(() => {
        const taxable = computedRows.reduce((s, r) => s + r.amount, 0);
        const freight = computedRows.reduce((s, r) => s + r.freight, 0);
        const gst = computedRows.reduce((s, r) => s + r.gstAmount, 0);
        const grandTotal = Math.round((taxable + freight + gst) * 100) / 100;
        return { taxable, freight, gst, grandTotal };
    }, [computedRows]);

    const exceedsLimit = totals.grandTotal > CASH_PURCHASE_LIMIT;

    const uploadBill = useMutation({ mutationFn: uploadStoreMaterialReceiptBill });

    const saveMutation = useMutation({
        mutationFn: async () => {
            if (!vendorName.trim()) throw new Error("Please select or enter Vendor Name.");
            if (!invoiceNumber.trim()) throw new Error("Please enter Invoice No.");
            if (!invoiceDate) throw new Error("Please select Invoice Date.");

            if (paymentRespStatus === "Payment To Be Done" && !paymentResponsiblePerson.trim()) {
                throw new Error("Please select Payment Responsible Person.");
            }
            if (paymentRespStatus === "Payment Done" && !paymentDoneBy.trim()) {
                throw new Error("Please select Payment Done By.");
            }

            const validLines = computedRows.filter((r) => r.item_description.trim() && r.qty > 0);
            if (!validLines.length) {
                throw new Error("Please select at least one item with Quantity greater than 0.");
            }

            if (exceedsLimit) {
                throw new Error("Cash Purchase limit is ₹10,000 only.");
            }

            const uploaded = bill ? await uploadBill.mutateAsync(bill) : null;
            const finalBillUrl = uploaded ? uploaded.file_url : existingBillUrl || null;

            const payload = {
                vendor_name: vendorName.trim(),
                vendor_gst: vendorGst.trim() || null,
                challan_number: challanNumber.trim() || null,
                invoice_number: invoiceNumber.trim(),
                invoice_date: invoiceDate,
                payment_terms: paymentTerms.trim() || null,
                payment_due_date: paymentDueDate || null,
                bill_file_url: finalBillUrl,
                payment_responsibility_status: paymentRespStatus,
                payment_done_by: paymentRespStatus === "Payment Done" ? paymentDoneBy.trim() : null,
                payment_responsible_person:
                    paymentRespStatus === "Payment To Be Done" ? paymentResponsiblePerson.trim() : null,
                remarks: remarks.trim() || null,
                lines: validLines.map((r) => ({
                    inventory_item_id: r.inventory_item_id ? Number(r.inventory_item_id) : null,
                    item_description: r.item_description.trim(),
                    uom: r.uom || "Nos",
                    received_quantity: r.qty,
                    unit_rate: r.rate,
                    gst_rate: r.gstPct,
                    freight_amount: r.freight,
                })),
            };

            return editingReceipt
                ? updateStoreCashPurchase(editingReceipt.id, payload)
                : createStoreCashPurchase(payload);
        },
        onSuccess: () => {
            client.invalidateQueries({ queryKey: ["store-material-receipts"] });
            client.invalidateQueries({ queryKey: ["store-inventory"] });
            client.invalidateQueries({ queryKey: ["store-dashboard"] });
            toast.success(
                editingReceipt
                    ? "Cash Purchase updated and inventory recalculated."
                    : "Cash Purchase saved and added to Inventory."
            );
            onSaved?.();
        },
        onError: (err) => toast.error(err.message || "Failed to save Cash Purchase."),
    });

    return (
        <main className="min-h-[calc(100vh-4rem)] w-full bg-slate-50 px-4 py-7 sm:px-6 lg:px-8">
            <div className="w-full">
                {/* Header */}
                <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-bold text-violet-700">
                                <Banknote className="h-3.5 w-3.5" />
                                Cash Purchase (Without PO)
                            </span>
                            <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                                    exceedsLimit
                                        ? "border-rose-300 bg-rose-50 text-rose-700"
                                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                                }`}
                            >
                                Max Limit: ₹10,000.00
                            </span>
                        </div>
                        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                            {editingReceipt ? "Edit Cash Purchase" : "New Cash Purchase"}
                        </h1>
                        <p className="mt-1.5 text-sm text-muted-foreground">
                            Record direct cash purchase up to ₹10,000 without a Purchase Order. Items will be added directly to Inventory.
                        </p>
                    </div>
                    <Button type="button" variant="outline" onClick={onCancel}>
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Materials Received List
                    </Button>
                </div>

                {!admin && (
                    <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        You have view-only access. Only Store Admin can save Cash Purchase entries.
                    </div>
                )}

                {exceedsLimit && (
                    <div className="mt-5 flex items-center gap-3 rounded-xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 shadow-sm">
                        <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
                        <span>Cash Purchase limit is ₹10,000 only. Current Grand Total is {money(totals.grandTotal)}. Please reduce items or amounts to ₹10,000 or less.</span>
                    </div>
                )}

                {/* Section 1: Purchase Details */}
                <section className="mt-6 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-3 border-b pb-4">
                        <div className="grid h-10 w-10 place-items-center rounded-lg bg-violet-50 text-violet-700">
                            <Banknote className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="font-bold">Purchase Details</h2>
                            <p className="text-xs text-muted-foreground">
                                Select a Cash Purchase Vendor or type a vendor name, then enter challan, invoice, payment terms, and bill upload.
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                        <Field label="Vendor Name *">
                            <input
                                required
                                disabled={!admin}
                                list="cash-purchase-vendors"
                                value={vendorName}
                                onChange={(e) => handleVendorChange(e.target.value)}
                                placeholder="Select or enter vendor name"
                                className={inputCls}
                            />
                            <datalist id="cash-purchase-vendors">
                                {vendors.map((v) => (
                                    <option key={v.id} value={v.vendor_name} />
                                ))}
                            </datalist>
                        </Field>

                        <Field label="GST No.">
                            <input
                                disabled
                                readOnly
                                value={vendorGst}
                                placeholder="Auto-filled from vendor"
                                className={`${inputCls} cursor-not-allowed bg-slate-100 text-slate-600`}
                            />
                        </Field>

                        <Field label="Challan No.">
                            <input
                                disabled={!admin}
                                value={challanNumber}
                                onChange={(e) => setChallanNumber(e.target.value)}
                                placeholder="Enter challan number"
                                className={inputCls}
                            />
                        </Field>

                        <Field label="Invoice No. *">
                            <input
                                required
                                disabled={!admin}
                                value={invoiceNumber}
                                onChange={(e) => setInvoiceNumber(e.target.value)}
                                placeholder="Enter invoice / bill number"
                                className={inputCls}
                            />
                        </Field>

                        <Field label="Invoice Date *">
                            <input
                                required
                                disabled={!admin}
                                type="date"
                                value={invoiceDate}
                                onChange={(e) => setInvoiceDate(e.target.value)}
                                className={inputCls}
                            />
                        </Field>

                        <Field label="Payment Term">
                            <input
                                disabled={!admin}
                                value={paymentTerms}
                                onChange={(e) => {
                                    setPaymentTerms(e.target.value);
                                    setDueDateManuallyEdited(false);
                                }}
                                placeholder="Enter payment term (e.g. Cash, 7 Days)"
                                className={inputCls}
                            />
                        </Field>

                        <Field label="Payment Due Date">
                            <input
                                disabled={!admin}
                                type="date"
                                value={paymentDueDate}
                                onChange={(e) => {
                                    setPaymentDueDate(e.target.value);
                                    setDueDateManuallyEdited(true);
                                }}
                                className={inputCls}
                            />
                        </Field>

                        <Field label="Bill Uploads">
                            {bill ? (
                                <div className={`${inputCls} flex items-center justify-between gap-2 border-emerald-300 bg-emerald-50/50`}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            try {
                                                window.open(URL.createObjectURL(bill), "_blank");
                                            } catch {}
                                        }}
                                        className="flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-emerald-800 hover:underline"
                                    >
                                        <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                                        <span className="truncate">{bill.name}</span>
                                    </button>
                                    {admin && (
                                        <button
                                            type="button"
                                            onClick={() => setBill(null)}
                                            className="rounded p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-700"
                                        >
                                            <X className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>
                            ) : existingBillUrl ? (
                                <div className={`${inputCls} flex items-center justify-between gap-2 border-slate-300 bg-slate-50`}>
                                    <a
                                        href={resolveFileUrl(existingBillUrl)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-cyan-700 hover:underline"
                                    >
                                        <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                                        <span className="truncate">Attached Bill</span>
                                    </a>
                                    {admin && (
                                        <div className="flex shrink-0 items-center gap-2">
                                            <label className="cursor-pointer text-xs font-semibold text-cyan-700 hover:underline">
                                                Change
                                                <input
                                                    type="file"
                                                    className="hidden"
                                                    accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls"
                                                    onChange={handleBillChange}
                                                />
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() => setExistingBillUrl(null)}
                                                className="rounded p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-700"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <label className={`${inputCls} flex cursor-pointer items-center gap-2 ${!admin ? "cursor-not-allowed opacity-60" : ""}`}>
                                    <Upload className="h-4 w-4 text-cyan-700" />
                                    <span className="truncate text-muted-foreground">Upload bill / invoice</span>
                                    <input
                                        disabled={!admin}
                                        type="file"
                                        className="hidden"
                                        accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls"
                                        onChange={handleBillChange}
                                    />
                                </label>
                            )}
                            <p className="mt-1 text-[10px] text-muted-foreground">Max file size: 200 KB (PDF / Image / Excel)</p>
                            {billError && <p className="mt-1 text-xs text-rose-600">{billError}</p>}
                        </Field>
                    </div>
                </section>

                {/* Section 2: Payment Responsibility */}
                <section className="mt-6 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-3 border-b pb-4">
                        <div className="grid h-10 w-10 place-items-center rounded-lg bg-cyan-50 text-cyan-700">
                            <UserCheck className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="font-bold">Payment Responsibility</h2>
                            <p className="text-xs text-muted-foreground">
                                Specify whether payment has been completed or is pending, and assign the employee name.
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 grid gap-5 md:grid-cols-3">
                        <Field label="Payment Status / Responsibility *">
                            <div className="mt-1.5 grid grid-cols-2 gap-2">
                                {[
                                    { value: "Payment To Be Done", icon: Clock, activeCls: "border-amber-500 bg-amber-50 text-amber-900" },
                                    { value: "Payment Done", icon: CheckCircle2, activeCls: "border-emerald-500 bg-emerald-50 text-emerald-900" },
                                ].map((opt) => {
                                    const Icon = opt.icon;
                                    const active = paymentRespStatus === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            disabled={!admin}
                                            onClick={() => setPaymentRespStatus(opt.value)}
                                            className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-semibold transition ${
                                                active ? opt.activeCls : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                            }`}
                                        >
                                            <Icon className="h-4 w-4 shrink-0" />
                                            <span>{opt.value}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </Field>

                        {paymentRespStatus === "Payment To Be Done" ? (
                            <Field label="Payment Responsible Person *">
                                <input
                                    required
                                    disabled={!admin}
                                    type="text"
                                    value={paymentResponsiblePerson}
                                    onChange={(e) => setPaymentResponsiblePerson(e.target.value)}
                                    placeholder="Enter responsible person name"
                                    className={inputCls}
                                />
                                <p className="mt-1 text-[11px] text-amber-700">Mandatory when payment is pending.</p>
                            </Field>
                        ) : (
                            <Field label="Payment Done By *">
                                <input
                                    required
                                    disabled={!admin}
                                    type="text"
                                    value={paymentDoneBy}
                                    onChange={(e) => setPaymentDoneBy(e.target.value)}
                                    placeholder="Enter name who made payment"
                                    className={inputCls}
                                />
                            </Field>
                        )}

                        <Field label="Remarks">
                            <input
                                disabled={!admin}
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                placeholder="Optional remarks or notes"
                                className={inputCls}
                            />
                        </Field>
                    </div>
                </section>

                {/* Section 3: PO Items Details (Editable Items Table) */}
                <section className="mt-6 overflow-hidden rounded-xl border bg-card shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
                        <div>
                            <h2 className="font-bold">PO Items Details</h2>
                            <p className="text-xs text-muted-foreground">
                                Select items from existing Inventory. U/M auto-fills, and Amount, GST, Freight &amp; Grand Total calculate automatically.
                            </p>
                        </div>
                        {admin && (
                            <Button type="button" size="sm" variant="outline" onClick={addLine} className="border-cyan-300 text-cyan-800 hover:bg-cyan-50">
                                <Plus className="mr-1.5 h-4 w-4" />
                                Add Item
                            </Button>
                        )}
                    </div>

                    <div className="overflow-x-auto">
                        <table data-store-no-enhance="true" className="w-full min-w-[1050px] text-sm">
                            <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="w-12 px-3 py-3 text-center">S.No.</th>
                                    <th className="min-w-[260px] px-3 py-3">Item Name</th>
                                    <th className="w-24 px-3 py-3 text-center">U/M</th>
                                    <th className="w-28 px-3 py-3 text-right">Quantity</th>
                                    <th className="w-28 px-3 py-3 text-right">Rate (₹)</th>
                                    <th className="w-28 px-3 py-3 text-right">Amount (₹)</th>
                                    <th className="w-28 px-3 py-3 text-right">GST (%)</th>
                                    <th className="w-28 px-3 py-3 text-right">Freight (₹)</th>
                                    <th className="w-32 px-3 py-3 text-right">Total (₹)</th>
                                    {admin && <th className="w-12 px-3 py-3 text-center"></th>}
                                </tr>
                            </thead>
                            <tbody>
                                {computedRows.map((row, idx) => (
                                    <tr key={idx} className="border-t hover:bg-slate-50/50">
                                        <td className="px-3 py-3 text-center font-medium text-muted-foreground">{idx + 1}</td>
                                        <td className="px-3 py-2">
                                            <GroupItemPicker
                                                disabled={!admin}
                                                vendorSelected={Boolean(vendorName.trim())}
                                                groupedInventory={groupedInventory}
                                                selectedId={row.inventory_item_id}
                                                selectedGroup={row.group_name}
                                                fallbackText={row.item_description}
                                                onSelect={(groupName, opt) => {
                                                    setLines((cur) =>
                                                        cur.map((l, i) =>
                                                            i === idx
                                                                ? {
                                                                      ...l,
                                                                      group_name: groupName,
                                                                      inventory_item_id: opt.id ? String(opt.id) : "",
                                                                      item_description: opt.label,
                                                                      uom: opt.uom || "Nos",
                                                                  }
                                                                : l
                                                        )
                                                    );
                                                }}
                                            />
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                            <select
                                                disabled={!admin}
                                                value={row.uom}
                                                onChange={(e) => updateLineField(idx, "uom", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 bg-white px-2 text-center text-xs font-semibold text-slate-700 outline-none focus:border-cyan-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
                                            >
                                                {row.uom && !uomList.includes(row.uom) && (
                                                    <option value={row.uom}>{row.uom}</option>
                                                )}
                                                {uomList.map((u) => (
                                                    <option key={u} value={u}>
                                                        {u}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                required
                                                disabled={!admin}
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                placeholder="0"
                                                value={row.received_quantity}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => updateLineField(idx, "received_quantity", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right outline-none focus:border-cyan-500"
                                            />
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                required
                                                disabled={!admin}
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                placeholder="0.00"
                                                value={row.unit_rate}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => updateLineField(idx, "unit_rate", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right outline-none focus:border-cyan-500"
                                            />
                                        </td>
                                        <td className="px-3 py-3 text-right font-medium text-slate-800">
                                            {money(row.amount)}
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                disabled={!admin}
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                placeholder="0"
                                                value={row.gst_rate}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => updateLineField(idx, "gst_rate", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right outline-none focus:border-cyan-500"
                                            />
                                            <span className="mt-0.5 block text-right text-[10px] text-slate-500">
                                                {money(row.gstAmount)}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                disabled={!admin}
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                placeholder="0.00"
                                                value={row.freight_amount}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => updateLineField(idx, "freight_amount", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right outline-none focus:border-cyan-500"
                                            />
                                        </td>
                                        <td className="px-3 py-3 text-right font-bold text-slate-900">
                                            {money(row.total)}
                                        </td>
                                        {admin && (
                                            <td className="px-3 py-2 text-center">
                                                <button
                                                    type="button"
                                                    disabled={lines.length <= 1}
                                                    onClick={() => removeLine(idx)}
                                                    className="rounded p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30"
                                                    title="Remove row"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Summary Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t bg-slate-50 p-4 text-sm">
                        <div className="text-xs font-medium text-slate-500">
                            {exceedsLimit ? (
                                <span className="font-bold text-rose-600">Cash Purchase limit is ₹10,000 only.</span>
                            ) : (
                                <span>Remaining within ₹10,000 limit: {money(CASH_PURCHASE_LIMIT - totals.grandTotal)}</span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-5">
                            <div>
                                <span className="text-muted-foreground">Taxable Amount: </span>
                                <strong>{money(totals.taxable)}</strong>
                            </div>
                            <div>
                                <span className="text-muted-foreground">Total Freight: </span>
                                <strong>{money(totals.freight)}</strong>
                            </div>
                            <div>
                                <span className="text-muted-foreground">Total GST: </span>
                                <strong>{money(totals.gst)}</strong>
                            </div>
                            <div
                                className={`rounded-lg border px-3 py-1.5 ${
                                    exceedsLimit
                                        ? "border-rose-300 bg-rose-50 text-rose-800"
                                        : "border-emerald-300 bg-emerald-50 text-emerald-900"
                                }`}
                            >
                                <span className="text-xs font-medium">Grand Total: </span>
                                <strong className="text-base">{money(totals.grandTotal)}</strong>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Actions */}
                <div className="mt-6 flex flex-wrap justify-end gap-3">
                    <Button type="button" variant="outline" onClick={onCancel}>
                        Cancel
                    </Button>
                    {admin && (
                        <Button
                            type="button"
                            disabled={saveMutation.isPending || uploadBill.isPending || exceedsLimit}
                            onClick={() => {
                                if (exceedsLimit) {
                                    toast.error("Cash Purchase limit is ₹10,000 only.");
                                    return;
                                }
                                saveMutation.mutate();
                            }}
                            className="bg-gradient-primary shadow-elegant hover:opacity-90"
                        >
                            <Save className="mr-2 h-4 w-4" />
                            {saveMutation.isPending
                                ? "Saving…"
                                : uploadBill.isPending
                                ? "Uploading bill…"
                                : editingReceipt
                                ? "Update Cash Purchase"
                                : "Save Cash Purchase"}
                        </Button>
                    )}
                </div>
            </div>
        </main>
    );
}
