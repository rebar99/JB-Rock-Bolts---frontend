import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Printer, Settings, ShoppingCart, Trash2, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItemCombobox } from "@/components/ItemCombobox";
import { ItemMasterManageDialog } from "@/components/ItemMasterManageDialog";
import { UomManageDialog } from "@/components/UomManageDialog";
import { createStoreOrder, fetchItemMasterList, fetchUomOptions, updateStoreOrder, fetchStoreVendors, fetchStoreInventory, fetchStoreOrders, fetchStorePOSequenceConfig } from "@/lib/api";
import { toast } from "sonner";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";
import { getItemOnlyName, amountInWords } from "@/components/store/PurchaseOrderSheet";


const emptyLine = () => ({ item_description: "", quantity: 1, uom: "Nos", unit_rate: 0, gst_rate: "" });

const getInitialLineGst = (item, order) => {
    if (item?.gst_rate != null && Number(item.gst_rate) > 0) return String(Number(item.gst_rate));
    if (order?.gst_rate === 5 || order?.gst_rate === 18) return String(order.gst_rate);
    return "";
};

const PAYMENT_TERM_PRESETS = [
    { label: "15 Days", value: "15 Days After Delivery" },
    { label: "30 Days", value: "30 Days After Delivery" },
    { label: "45 Days", value: "45 Days After Delivery" },
    { label: "60 Days", value: "60 Days After Delivery" },
    { label: "90 Days", value: "90 Days After Delivery" },
    { label: "Immediate", value: "Immediate / On Delivery" },
    { label: "100% Adv", value: "100% Advance" },
];

const inputClass = "mt-1.5 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";
const Field = ({ label, children, className = "" }) => (
    <div className={`flex flex-col justify-end text-sm font-medium text-slate-700 ${className}`}>
        <label className="text-xs font-semibold text-slate-700 min-h-[1.25rem] flex items-end">
            {label}
        </label>
        {children}
    </div>
);

/** Compute default financial year tag (e.g. "26-27") from current date.
 *  Financial year: April to March.
 */
function defaultFYTag() {
    const now = new Date();
    const calYear = now.getFullYear();
    const fyStart = now.getMonth() >= 3 ? calYear : calYear - 1;
    return `${String(fyStart).slice(2)}-${String(fyStart + 1).slice(2)}`;
}

/** Parse PO number into prefix, series (e.g. "21"), and financial year (e.g. "26-27") */
function parsePONumber(orderNumber) {
    if (!orderNumber) return { prefix: "STR/0199/", series: "", fy: "" };
    const m = String(orderNumber).match(/^(.*\/)?([^-]+)-(.*)$/);
    if (m) {
        return { prefix: m[1] || "STR/0199/", series: m[2], fy: m[3] };
    }
    return { prefix: "STR/0199/", series: "", fy: "" };
}

/** Build PO number from series count + financial year tag */
function buildPONumber(series, fyTag, prefix = "STR/0199/") {
    const s = String(series ?? "").trim();
    const fy = String(fyTag ?? "").trim();
    return `${prefix}${s}-${fy}`;
}

export default function PurchaseOrderForm({ orders = [], admin = false, onBack, editingOrder = null, initialPoType = null, initialCompany = null, initialItem = null, backLabel = null }) {
    const queryClient = useQueryClient();
    const [manageItemsOpen, setManageItemsOpen] = useState(false);
    const [manageUomOpen, setManageUomOpen] = useState(false);
    // Store PO items have their own master. Marketing PO items are never
    // shown or changed from this Store Purchase workflow.
    const { data: itemMasterList = [] } = useQuery({ queryKey: ["item-master", "STORE"], queryFn: () => fetchItemMasterList("STORE") });
    const { data: uomOptions = [] } = useQuery({ queryKey: ["uom", "STORE"], queryFn: () => fetchUomOptions("STORE") });
    const { data: vendorList = [] } = useQuery({ queryKey: ["store-vendors"], queryFn: fetchStoreVendors });
    const { data: storeInventory = [] } = useQuery({ queryKey: ["store-inventory"], queryFn: fetchStoreInventory });
    const { data: allOrders = orders } = useQuery({
        queryKey: ["store-orders"],
        queryFn: fetchStoreOrders,
        initialData: orders.length > 0 ? orders : undefined,
    });
    const { data: poSequenceConfigs = [] } = useQuery({
        queryKey: ["store-po-sequence-config"],
        queryFn: fetchStorePOSequenceConfig,
    });

    // Final approved / completed POs hide the Last PO Price column
    const isFinalApproved = Boolean(editingOrder && ["Approved", "Final Approved", "Finally Approved", "Completed"].includes(editingOrder.status));

    // Previous POs candidate list sorted by date desc, excluding current order
    const candidateOrders = useMemo(() => {
        const list = Array.isArray(allOrders) && allOrders.length > 0 ? allOrders : (Array.isArray(orders) ? orders : []);
        return list
            .filter(o => !editingOrder || Number(o.id) !== Number(editingOrder.id))
            .sort((a, b) => {
                const getMs = (o) => {
                    if (o.po_date) {
                        const ms = new Date(`${o.po_date}T00:00:00`).getTime();
                        if (!isNaN(ms)) return ms;
                    }
                    if (o.created_at) {
                        const ms = new Date(o.created_at).getTime();
                        if (!isNaN(ms)) return ms;
                    }
                    return 0;
                };
                const diff = getMs(b) - getMs(a);
                if (diff !== 0) return diff;
                return (Number(b.id) || 0) - (Number(a.id) || 0);
            });
    }, [allOrders, orders, editingOrder]);

    // Fast, automatic lookup of the latest previous PO price for a selected item
    const findLastPoPrice = (itemDescription) => {
        if (!itemDescription || !String(itemDescription).trim()) return null;
        const norm = (str) => String(str || "").toLowerCase().replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim();
        const target = norm(itemDescription);
        const targetClean = norm(getItemOnlyName(itemDescription, itemMasterList));
        if (!target) return null;

        // First pass: exact normalized match
        for (const order of candidateOrders) {
            const lines = order.items || order.line_items || [];
            for (const line of lines) {
                const rawDesc = line.item_description || line.item_name || "";
                if (norm(rawDesc) === target) {
                    const rate = Number(line.unit_rate);
                    if (!isNaN(rate) && rate > 0) {
                        return rate;
                    }
                }
            }
        }

        // Second pass: match ignoring group-name prefix (e.g. "Packing Materials DCP COVER SHEET 6 MTR" == "DCP COVER SHEET 6 MTR")
        if (targetClean) {
            for (const order of candidateOrders) {
                const lines = order.items || order.line_items || [];
                for (const line of lines) {
                    const rawDesc = line.item_description || line.item_name || "";
                    const lineClean = norm(getItemOnlyName(rawDesc, itemMasterList));
                    if (lineClean === targetClean || norm(rawDesc).endsWith(" " + targetClean)) {
                        const rate = Number(line.unit_rate);
                        if (!isNaN(rate) && rate > 0) {
                            return rate;
                        }
                    }
                }
            }
        }

        return null;
    };

    const initialParsed = useMemo(() => {
        if (editingOrder?.order_number) {
            return parsePONumber(editingOrder.order_number);
        }
        const targetComp = initialCompany || "RE-Bar Couplers India Private Limited";
        // Check if Super Admin configured a starting sequence for this company
        const cfg = (poSequenceConfigs || []).find(c => c.company === targetComp);
        if (cfg && cfg.next_number) {
            const prefix = cfg.prefix || "STR/0199/";
            const series = String(cfg.next_number).padStart(2, "0");
            return { prefix, series, fy: defaultFYTag() };
        }
        // Fallback: count company orders
        const companyOrders = (orders || []).filter(o =>
            (o.company || "RE-Bar Couplers India Private Limited") === targetComp
        );
        const defaultSeries = String(companyOrders.length + 1).padStart(2, "0");
        return { prefix: "STR/0199/", series: defaultSeries, fy: defaultFYTag() };
    }, [editingOrder, orders, initialCompany, poSequenceConfigs]);

    // Financial year and PO series number are both editable
    const [financialYear, setFinancialYear] = useState(() => initialParsed.fy || defaultFYTag());
    const [poSeries, setPoSeries] = useState(() => initialParsed.series || "01");

    const [form, setForm] = useState(() => {
        if (editingOrder) {
            return {
                ...editingOrder,
                company: editingOrder.company || initialCompany || "RE-Bar Couplers India Private Limited",
                po_type: editingOrder.po_type || "Regular Vendor PO",
                // Older records may still contain the retired Draft status.  Show
                // them as Pending Approval so the status selector never appears blank.
                status: editingOrder.status === "Draft" ? "Pending Approval" : editingOrder.status,
                po_date: editingOrder.po_date || new Date().toISOString().slice(0, 10),
                items: (editingOrder.items || []).map(item => ({ item_description: item.item_description, quantity: item.quantity, uom: item.uom, unit_rate: item.unit_rate, gst_rate: getInitialLineGst(item, editingOrder) })),
            };
        }
        if (initialItem) {
            const desc = (initialItem.stock_item && initialItem.stock_item !== "General")
                ? initialItem.stock_item
                : (initialItem.name || "");
            const rate = Number(initialItem.rate || 0);
            const uom = initialItem.uom || "Nos";
            return {
                company: initialCompany || "RE-Bar Couplers India Private Limited",
                order_number: buildPONumber(initialParsed.series, initialParsed.fy || defaultFYTag()),
                po_type: initialPoType || "Regular Vendor PO",
                supplier: initialItem.vendor_name || "",
                vendor_code: "",
                vendor_address: "",
                vendor_contact: "",
                vendor_gst: "",
                po_date: new Date().toISOString().slice(0, 10),
                reference: "Re-Order from Inventory",
                gst_rate: 18,
                round_off: 0,
                freight_charges: 0,
                freight_gst_type: "With GST",
                price_basis: "FOR Tahliwal",
                packing_terms: "In your scope",
                freight_terms: "Extra",
                insurance_terms: "Included",
                delivery_terms: "",
                inspection_terms: "At our Store Department",
                warranty_terms: "Only genuine material",
                payment_terms: "",
                quantity_variance: "As per actual",
                notes: `Re-order for ${initialItem.name}${initialItem.stock_item ? ` - ${initialItem.stock_item}` : ""}`,
                items: [{ item_description: desc, quantity: "", uom: uom, unit_rate: "", gst_rate: "" }],
                status: "Pending Approval",
            };
        }
        return {
            company: initialCompany || "RE-Bar Couplers India Private Limited",
            order_number: buildPONumber(initialParsed.series, initialParsed.fy || defaultFYTag()),
            po_type: initialPoType || "Regular Vendor PO",
            supplier: "",
            vendor_code: "",
            vendor_address: "",
            vendor_contact: "",
            vendor_gst: "",
            po_date: new Date().toISOString().slice(0, 10),
            reference: "Repeat Order",
            gst_rate: 18,
            round_off: 0,
            freight_charges: 0,
            freight_gst_type: "With GST",
            price_basis: "FOR Tahliwal",
            packing_terms: "In your scope",
            freight_terms: "Extra",
            insurance_terms: "Included",
            delivery_terms: "",
            inspection_terms: "At our Store Department",
            warranty_terms: "Only genuine material",
            payment_terms: "",
            quantity_variance: "As per actual",
            notes: "",
            items: [emptyLine()],
            status: "Pending Approval",
        };
    });

    // Sync PO series & order_number once configs/orders finish loading
    useEffect(() => {
        if (editingOrder) return; // Don't auto-change when editing
        setPoSeries(initialParsed.series);
        setForm(curr => ({
            ...curr,
            order_number: buildPONumber(initialParsed.series, financialYear || initialParsed.fy || defaultFYTag(), initialParsed.prefix),
        }));
    }, [initialParsed.series, initialParsed.prefix, editingOrder]);

    // When PO Series / sequence number changes (e.g. user changes "21" to another number)
    const handleSeriesChange = (newSeries) => {
        setPoSeries(newSeries);
        setForm(curr => {
            const parsed = parsePONumber(curr.order_number);
            const prefix = parsed.prefix || "STR/0199/";
            const fy = financialYear || parsed.fy || defaultFYTag();
            return { ...curr, order_number: `${prefix}${newSeries}-${fy}` };
        });
    };

    // Rebuild order_number whenever financial year changes
    const handleFYChange = (newFY) => {
        setFinancialYear(newFY);
        setForm(curr => {
            const parsed = parsePONumber(curr.order_number);
            const prefix = parsed.prefix || "STR/0199/";
            const series = poSeries || parsed.series || "01";
            return { ...curr, order_number: `${prefix}${series}-${newFY}` };
        });
    };

    // When PO number is edited directly in the PO Number field
    const handleOrderNumberChange = (newOrderNumber) => {
        change("order_number", newOrderNumber);
        const parsed = parsePONumber(newOrderNumber);
        if (parsed.series) {
            setPoSeries(parsed.series);
        }
        if (parsed.fy) {
            setFinancialYear(parsed.fy);
        }
    };
    const totals = useMemo(() => {
        const subtotal = form.items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_rate) || 0), 0);
        const gstAmount = form.items.reduce((sum, item) => {
            const basic = (Number(item.quantity) || 0) * (Number(item.unit_rate) || 0);
            return sum + (basic * (Number(item.gst_rate) || 0)) / 100;
        }, 0);
        const itemsTotal = subtotal + gstAmount;
        const freightCharges = Number(form.freight_charges) || 0;
        const freightGst = form.freight_gst_type === "Without GST" ? 0 : freightCharges * 18 / 100;
        // round_off is display-only / informational — it does NOT affect the grand total
        return { subtotal, gstAmount, itemsTotal, freightCharges, freightGst, grandTotal: itemsTotal + freightCharges + freightGst };
    }, [form.items, form.freight_charges, form.freight_gst_type]);
    const change = (key, value) => setForm(current => ({ ...current, [key]: value }));

    // Track if form has changed from original (only for edit mode)
    const initialFormRef = useMemo(() => editingOrder ? JSON.stringify({
        ...editingOrder,
        po_type: editingOrder.po_type || "Regular Vendor PO",
        status: editingOrder.status === "Draft" ? "Pending Approval" : editingOrder.status,
        po_date: editingOrder.po_date || new Date().toISOString().slice(0, 10),
        items: (editingOrder.items || []).map(item => ({ item_description: item.item_description, quantity: item.quantity, uom: item.uom, unit_rate: item.unit_rate, gst_rate: getInitialLineGst(item, editingOrder) })),
    }) : null, [editingOrder]);
    const isDirty = !editingOrder || JSON.stringify(form) !== initialFormRef;

    // Defined before useEffect so it can be referenced without hoisting issues
    const applyVendorToPO = (vendor) => {
        if (!vendor) return;
        const contactParts = [vendor.person_name, vendor.contact].filter(Boolean);
        const vendorUoms = Array.isArray(vendor.uoms_supplied) ? vendor.uoms_supplied : [];
        const vendorFirstUom = vendorUoms.length > 0
            ? (uomOptions.find(u => u.name.toLowerCase() === vendorUoms[0].toLowerCase())?.name || vendorUoms[0])
            : null;

        setForm(current => ({
            ...current,
            supplier: vendor.vendor_name,
            vendor_gst: vendor.vendor_gst || current.vendor_gst || "",
            vendor_contact: contactParts.length > 0 ? contactParts.join(" - ") : current.vendor_contact,
            vendor_address: vendor.address || current.vendor_address || "",
            items: vendorFirstUom
                ? current.items.map(it => ({ ...it, uom: vendorFirstUom }))
                : current.items
        }));
        toast.success(`Vendor "${vendor.vendor_name}" details auto-filled.`);
    };

    // When opened via Re-Order from Inventory, find the previous vendor for this item
    const reorderVendorName = useMemo(() => {
        if (!initialItem) return null;
        if (initialItem.vendor_name && String(initialItem.vendor_name).trim()) {
            return String(initialItem.vendor_name).trim();
        }
        // Fallback: check candidate orders to find previous PO supplier for this item
        const desc = (initialItem.stock_item && initialItem.stock_item !== "General")
            ? initialItem.stock_item
            : (initialItem.name || "");
        const norm = (str) => String(str || "").toLowerCase().replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim();
        const target = norm(desc);
        if (target) {
            for (const order of candidateOrders) {
                const lines = order.items || order.line_items || [];
                if (lines.some(l => norm(l.item_description) === target)) {
                    if (order.supplier && String(order.supplier).trim()) {
                        return String(order.supplier).trim();
                    }
                }
            }
        }
        return null;
    }, [initialItem, candidateOrders]);

    // Vendor options to display: when reordering, show ONLY the previous vendor of this item/PO
    const selectableVendors = useMemo(() => {
        const activeVendors = vendorList.filter(v => v.status !== "Inactive" && (v.vendor_type || "approved") !== "cash_purchase");
        if (initialItem && reorderVendorName) {
            const norm = reorderVendorName.toLowerCase();
            const matched = activeVendors.filter(v => (v.vendor_name || "").trim().toLowerCase() === norm);
            if (matched.length > 0) return matched;
            const matchedAny = vendorList.filter(v => (v.vendor_name || "").trim().toLowerCase() === norm);
            if (matchedAny.length > 0) return matchedAny;
            return [{
                id: "reorder-prev-vendor",
                vendor_name: reorderVendorName,
                person_name: "",
                vendor_gst: form.vendor_gst || ""
            }];
        }
        return activeVendors;
    }, [vendorList, initialItem, reorderVendorName, form.vendor_gst]);

    // Auto-fill vendor details when opened via Re-Order from Inventory
    useEffect(() => {
        if (!initialItem) return;
        const vendorName = (reorderVendorName || initialItem.vendor_name || "").trim();
        if (vendorName) {
            if (vendorList.length > 0) {
                const matched = vendorList.find(v => (v.vendor_name || "").trim().toLowerCase() === vendorName.toLowerCase());
                if (matched) {
                    applyVendorToPO(matched);
                    return;
                }
            }
            if (!form.supplier) {
                change("supplier", vendorName);
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialItem, vendorList, reorderVendorName]);

    const handleSelectVendor = (vendorName) => {
        change("supplier", vendorName);
        const matched = selectableVendors.find(v => (v.vendor_name || "").trim().toLowerCase() === vendorName.trim().toLowerCase())
            || vendorList.find(v => (v.vendor_name || "").trim().toLowerCase() === vendorName.trim().toLowerCase());
        if (matched) {
            applyVendorToPO(matched);
        }
    };

    const currentMatchedVendor = useMemo(() => {
        if (!form.supplier) return null;
        return vendorList.find(v => (v.vendor_name || "").trim().toLowerCase() === form.supplier.trim().toLowerCase()) || null;
    }, [vendorList, form.supplier]);

    // Helper to clean/normalize text for flexible matching
    const cleanStr = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

    // Filter to ONLY the selected vendor's items & sizes (show only this vendor's items, not all)
    const vendorFilteredItems = useMemo(() => {
        if (!itemMasterList || itemMasterList.length === 0) return [];
        if (!currentMatchedVendor) return itemMasterList;

        const rawSupplied = currentMatchedVendor.items_supplied;
        const supplied = Array.isArray(rawSupplied)
            ? rawSupplied
            : (typeof rawSupplied === "string" ? (() => { try { return JSON.parse(rawSupplied); } catch { return []; } })() : []);

        // If vendor has no items configured in vendor master, show all items
        if (!supplied || supplied.length === 0) return itemMasterList;

        const suppliedClean = supplied.map(cleanStr).filter(s => s.length >= 2);
        if (suppliedClean.length === 0) return itemMasterList;

        const matched = [];

        for (const item of itemMasterList) {
            const itemNorm = cleanStr(item.name);
            // Check if the GROUP NAME itself matches any supplied entry
            const groupNameMatch = suppliedClean.some(sc => (sc.length >= 3 && itemNorm.includes(sc)) || (itemNorm.length >= 3 && sc.includes(itemNorm)));

            if (Array.isArray(item.sizes) && item.sizes.length > 0) {
                if (groupNameMatch) {
                    // Group name matched — include ALL sizes
                    matched.push(item);
                } else {
                    // Check if ANY size from this group matches vendor's supplied list
                    const anySizeMatch = item.sizes.some(sz => {
                        const szNorm = cleanStr(sz.size || sz);
                        return suppliedClean.some(sc => (sc.length >= 3 && szNorm.includes(sc)) || (szNorm.length >= 3 && sc.includes(szNorm)));
                    });

                    if (anySizeMatch) {
                        // If ANY size matched, include ALL sizes from this group
                        matched.push(item);
                    }
                }
            } else if (groupNameMatch) {
                matched.push(item);
            }
        }

        // Return ONLY the matched items for this vendor (if none matched, fallback to itemMasterList)
        return matched.length > 0 ? matched : itemMasterList;
    }, [currentMatchedVendor, itemMasterList]);

    // UOM options allowed for the current selected vendor
    const currentVendorUomOptions = useMemo(() => {
        if (!currentMatchedVendor) return uomOptions;
        const vendorUoms = Array.isArray(currentMatchedVendor.uoms_supplied) ? currentMatchedVendor.uoms_supplied : [];
        if (vendorUoms.length === 0) return uomOptions;

        // Filter master uomOptions by vendor's uoms_supplied
        const matched = uomOptions.filter(u =>
            vendorUoms.some(vu => vu.toLowerCase() === u.name.toLowerCase())
        );
        // Include any vendor UOM not yet in master options
        vendorUoms.forEach(vu => {
            if (!matched.some(m => m.name.toLowerCase() === vu.toLowerCase())) {
                const properName = vu.charAt(0).toUpperCase() + vu.slice(1);
                matched.push({ id: vu, name: properName });
            }
        });
        return matched.length > 0 ? matched : uomOptions;
    }, [currentMatchedVendor, uomOptions]);

    // Helper to find the correct UOM for an item description under the current vendor
    const findUomForItem = (itemDescription, selectedItemObj = null, selectedSizeObj = null) => {
        // Priority 1: If current vendor has uoms_supplied configured, use vendor's UOM!
        if (currentMatchedVendor) {
            const vendorUoms = Array.isArray(currentMatchedVendor.uoms_supplied) ? currentMatchedVendor.uoms_supplied : [];
            if (vendorUoms.length > 0) {
                if (vendorUoms.length === 1) {
                    const match = uomOptions.find(u => u.name.toLowerCase() === vendorUoms[0].toLowerCase());
                    return match ? match.name : vendorUoms[0];
                }
                // If multiple vendor UOMs, check if item's default UOM matches one
                const itemDefault = selectedSizeObj?.uom || selectedItemObj?.uom || null;
                if (itemDefault && vendorUoms.some(v => v.toLowerCase() === itemDefault.toLowerCase())) {
                    const match = uomOptions.find(u => u.name.toLowerCase() === itemDefault.toLowerCase());
                    return match ? match.name : itemDefault;
                }
                if (itemDescription) {
                    const clean = itemDescription.trim().toLowerCase();
                    for (const inv of storeInventory) {
                        const invFull = `${inv.name} ${inv.stock_item || ""}`.trim().toLowerCase();
                        if ((invFull === clean || inv.name.trim().toLowerCase() === clean) && inv.uom) {
                            if (vendorUoms.some(v => v.toLowerCase() === inv.uom.toLowerCase())) {
                                const match = uomOptions.find(u => u.name.toLowerCase() === inv.uom.toLowerCase());
                                return match ? match.name : inv.uom;
                            }
                        }
                    }
                }
                const firstMatch = uomOptions.find(u => u.name.toLowerCase() === vendorUoms[0].toLowerCase());
                return firstMatch ? firstMatch.name : vendorUoms[0];
            }
        }

        // Priority 2: Fallback to item / inventory UOM if vendor has no UOMs configured
        if (selectedSizeObj?.uom) return selectedSizeObj.uom;
        if (selectedItemObj?.uom) return selectedItemObj.uom;
        if (!itemDescription) return null;
        const clean = itemDescription.trim().toLowerCase();

        // Check itemMasterList
        for (const item of itemMasterList) {
            if (item.sizes) {
                for (const s of item.sizes) {
                    const full = `${item.name} ${s.size}`.trim().toLowerCase();
                    if (full === clean && s.uom) return s.uom;
                }
            }
            if (item.name.trim().toLowerCase() === clean && item.uom) return item.uom;
        }

        // Check storeInventory
        for (const inv of storeInventory) {
            const invFull = `${inv.name} ${inv.stock_item || ""}`.trim().toLowerCase();
            if (invFull === clean && inv.uom) return inv.uom;
            if (inv.name.trim().toLowerCase() === clean && inv.uom) return inv.uom;
            if (inv.stock_items) {
                for (const si of inv.stock_items) {
                    const sFull = `${inv.name} ${si.name}`.trim().toLowerCase();
                    if (sFull === clean && si.uom) return si.uom;
                    if (si.name.trim().toLowerCase() === clean && si.uom) return si.uom;
                }
            }
        }

        // Check past PO lines from orders
        for (const ord of orders) {
            for (const it of ord.items || []) {
                if ((it.item_description || "").trim().toLowerCase() === clean && it.uom) {
                    return it.uom;
                }
            }
        }

        return null;
    };

    // When an item is selected, automatically detect and populate its UOM
    const handleItemDescriptionChange = (index, value, itemObj = null, sizeObj = null) => {
        const detectedUom = findUomForItem(value, itemObj, sizeObj);
        setForm(current => ({
            ...current,
            items: current.items.map((line, i) => {
                if (i !== index) return line;
                return {
                    ...line,
                    item_description: value,
                    uom: detectedUom || line.uom || "Nos"
                };
            })
        }));
    };

    const isLocalVendor = form.po_type === "One Time Vendor PO" || form.po_type === "One Time PO" || form.po_type === "One time PO" || form.po_type === "Local Vendor PO";
    const changeLine = (index, key, value) => setForm(current => ({ ...current, items: current.items.map((line, i) => i === index ? { ...line, [key]: value } : line) }));
    const save = useMutation({
        mutationFn: data => editingOrder ? updateStoreOrder(editingOrder.id, data) : createStoreOrder(data),
        onSuccess: result => { queryClient.invalidateQueries({ queryKey: ["store-orders"] }); queryClient.invalidateQueries({ queryKey: ["my-pending-po-approvals"] }); toast.success(editingOrder && result?.status === "Pending Approval" ? "Purchase Order updated and resubmitted for Approved By review." : editingOrder ? "Purchase Order updated successfully." : "Purchase Order saved successfully."); onBack?.(); },
        onError: error => toast.error(error.message),
    });
    const submit = event => {
        event.preventDefault();
        if (!admin) return toast.error("Only Store Admin can save a Purchase Order.");
        if (!form.order_number?.trim()) return toast.error("PO Number is required.");
        if (editingOrder && !isDirty) return toast.info("No changes made. Please update something before saving.");
        if (form.items.some(item => !item.item_description.trim() || Number(item.quantity) <= 0)) return toast.error("Enter an item description and quantity for every line.");
        if (form.items.some(item => item.gst_rate === "" || item.gst_rate === null || item.gst_rate === undefined || ![5, 18].includes(Number(item.gst_rate)))) return toast.error("Please select GST (5% or 18%) for every item line.");
        save.mutate({ ...form, order_number: form.order_number.trim(), gst_rate: Number(form.gst_rate) || 0, round_off: Number(form.round_off), freight_charges: Number(form.freight_charges) || 0, items: form.items.map(item => ({ ...item, quantity: Number(item.quantity), unit_rate: Number(item.unit_rate), gst_rate: Number(item.gst_rate) || 0 })) });
    };
    const money = value => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const formatNumber = value => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
    const isJBEC = (form.company || "").toLowerCase().includes("jbec");
    const companyTitle = isJBEC
        ? "JBEC CONSTRUCTION INDIA PRIVATE LIMITED"
        : "RE-Bar Couplers India Private Limited";

    return <main className="store-purchase-po mx-auto max-w-7xl p-5 sm:p-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                {isJBEC ? (
                    <div className="flex items-center gap-4">
                        <img src={jbEngineeringLogo} alt="JB Engineering" className="h-16 w-24 rounded-lg border object-contain" />
                        <div>
                            <h1 className="text-2xl font-extrabold text-red-700 sm:text-3xl">
                                JBEC Construction India Private Limited
                            </h1>
                            <p className="mt-1 font-semibold text-slate-800">
                                HO: 10 A&amp;B, Block 23, Industrial Area, Village Nangal Jarialan, Distt. Una, Himachal Pradesh – 177212 India
                            </p>
                            <p className="mt-1 text-sm font-semibold text-slate-700">
                                Cell: +91 9434086599 · Contactus@jbengineeringcorporation.com
                            </p>
                            <p className="text-sm font-semibold text-slate-700">
                                www.jbengineeringcorporation.com · GST No. 02AAHCJ0645C1Z7
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-4">
                        <img src={jbEngineeringLogo} alt="JB Engineering" className="h-16 w-24 rounded-lg border object-contain" />
                        <div>
                            <h1 className="text-2xl font-extrabold text-red-700 sm:text-3xl">RE-Bar Couplers India Private Limited</h1>
                            <p className="mt-1 font-semibold text-slate-800">VPO Palkwaha, Tehsil Haroli, District Una, Himachal Pradesh - 177220</p>
                            <p className="font-semibold text-slate-800">HO: 10 A&amp;B, Block 23, Industrial Area, Nangal Jarialan, Distt. Una - 177212</p>
                            <p className="mt-1 text-sm font-semibold text-slate-700">Cell: +91 9888603791 · seema@jbengineeringcorporation.com</p>
                            <p className="text-sm font-semibold text-slate-700">www.jbengineeringcorporation.com · GST No. 02AAFCR5621L1ZG</p>
                        </div>
                    </div>
                )}
                <div className="flex shrink-0 gap-2">{onBack && <Button type="button" variant="outline" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />{backLabel || "PO List"}</Button>}</div>
            </div>
            <div className="mt-5 border-t pt-5"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-700">Vendor document</p><h2 className="mt-1 text-3xl font-bold text-slate-950">{editingOrder ? "Edit Purchase Order" : "Create Purchase Order"}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{editingOrder ? "Update vendor, material lines, rates, quantities, status and PO terms. Items/Stock records are independent from this Purchase Order." : "Enter the vendor details, item lines, GST, totals and terms to create the purchase order."}</p></div>
        </div>
        {!admin && <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">You have View Only access. You can view purchase orders, but only a Store Admin can save them.</div>}
        {initialItem && (
            <div className="mt-5 rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-900">
                <strong>Re-Order:</strong> {initialItem.name}{initialItem.stock_item ? ` › ${initialItem.stock_item}` : ""} — Item details have been pre-filled. Enter the required quantity to complete this Purchase Order.
            </div>
        )}
        {!editingOrder && !initialPoType && <section className="mt-5 rounded-xl border bg-white p-5 shadow-sm sm:p-6"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">PO Type</p><h2 className="mt-1 text-lg font-bold">Choose the purchase-order flow</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => change("po_type", "Regular Vendor PO")} className={`rounded-xl border-2 p-4 text-left transition ${!isLocalVendor ? "border-cyan-600 bg-cyan-50" : "border-slate-200 hover:border-cyan-200"}`}><p className="font-bold text-slate-950">Approved Vendor</p><p className="mt-1 text-xs text-slate-600">Full vendor details, GST, delivery address and standard terms.</p></button><button type="button" onClick={() => change("po_type", "One Time Vendor PO")} className={`rounded-xl border-2 p-4 text-left transition ${isLocalVendor ? "border-cyan-600 bg-cyan-50" : "border-slate-200 hover:border-cyan-200"}`}><p className="font-bold text-slate-950">One Time PO</p><p className="mt-1 text-xs text-slate-600">Quick, simple form for local purchases with only the essential fields.</p></button></div></section>}
        <div className="po-print-sheet hidden">
            <div className="po-print-company"><img src={jbEngineeringLogo} alt="JB Engineering" /><div><h1>RE-Bar Couplers India Private Limited</h1><p>VPO Palkwaha, Tehsil Haroli, District Una, Himachal Pradesh - 177220</p><p>HO: 10 A&amp;B, Block 23, Industrial Area, Nangal Jarialan, Distt. Una, Himachal Pradesh - 177212</p><p>Cell No. +91 9888603791 · seema@jbengineeringcorporation.com</p><p>www.jbengineeringcorporation.com · GST No. 02AAFCR5621L1ZG</p></div></div>
            <div className="po-print-title"><span>Vendor Code: {form.vendor_code || "—"}</span><strong>PURCHASE ORDER</strong></div>
            <div className="po-print-meta"><div><p><b>Vendor:</b> {form.supplier || "—"}</p><p className="preline">{form.vendor_address || "Vendor address not provided"}</p><p><b>Kind Att:</b> {form.vendor_contact || "—"}</p><p><b>GST No.:</b> {form.vendor_gst || "—"}</p></div><div><p><b>PO No:</b> {form.order_number}</p><p><b>Dated:</b> {form.po_date ? new Date(`${form.po_date}T00:00:00`).toLocaleDateString("en-IN") : "—"}</p><p><b>Reference:</b> {form.reference || "—"}</p><p><b>Status:</b> {form.status}</p></div></div>
            <p className="po-print-intro">Please supply the following goods subject to the terms and conditions mentioned herein.</p>
            <table className="po-print-table"><thead><tr><th>Sr. No.</th><th>Item Description</th><th>Quantity</th><th>UoM</th><th>Unit Rate (INR)</th><th>Basic Amount (INR)</th><th>GST</th><th>Total Amount (INR)</th></tr></thead><tbody>{form.items.map((line, index) => { const basic = (Number(line.quantity) || 0) * (Number(line.unit_rate) || 0); const gstPct = Number(line.gst_rate) || 0; const lineTotal = basic + (basic * gstPct) / 100; return <tr key={index}><td>{index + 1}</td><td>{getItemOnlyName(line.item_description, itemMasterList) || "—"}</td><td>{formatNumber(line.quantity)}</td><td>{line.uom || "—"}</td><td>{money(Number(line.unit_rate) || 0)}</td><td>{money(basic)}</td><td>{gstPct ? `${gstPct}%` : "—"}</td><td>{money(lineTotal)}</td></tr>; })}</tbody></table>
            <div className="po-print-totals"><p><span>Total</span><b>{money(totals.itemsTotal)}</b></p>{totals.freightCharges > 0 && <p><span>Freight Charges</span><b>{money(totals.freightCharges)}</b></p>}{totals.freightCharges > 0 && <p><span>GST on Freight ({form.freight_gst_type === "Without GST" ? "Without GST" : "18%"})</span><b>{money(totals.freightGst)}</b></p>}<p><span>Rounded off</span><b>{money(Number(form.round_off) || 0)}</b></p><p className="grand"><span>Total Amount Including Taxes</span><b>{money(totals.grandTotal)}</b></p></div>
            <section className="po-print-terms"><h3>Terms and Conditions</h3><p><b>Price:</b> {form.price_basis || "—"}</p><p><b>Packing &amp; Forwarding:</b> {form.packing_terms || "—"}</p><p><b>Freight &amp; Transportation:</b> {form.freight_terms || "—"}</p><p><b>Insurance:</b> {form.insurance_terms || "—"}</p><p><b>Delivery:</b> {form.delivery_terms || "—"}</p><p><b>Inspection:</b> {form.inspection_terms || "—"}</p><p><b>Guarantee / Warranty:</b> {form.warranty_terms || "—"}</p><p><b>Payment Terms:</b> {form.payment_terms || "—"}</p>{form.notes && <p><b>Notes:</b> {form.notes}</p>}</section>
            <div className="po-print-signatures"><span>Prepared By</span><span>Checked By</span><span>Approved By</span><span>For {companyTitle}</span></div>
        </div>
        <style>{`.local-vendor-po > section:nth-of-type(2) > div:nth-of-type(2) > label:nth-child(4), .local-vendor-po > section:nth-of-type(2) > div:nth-of-type(2) > label:nth-child(5), .local-vendor-po > section:nth-of-type(2) > div:nth-of-type(2) > label:nth-child(6), .local-vendor-po > section:nth-of-type(2) > div:nth-of-type(2) > label:nth-child(7), .local-vendor-po > section:nth-of-type(2) > div:nth-of-type(3), .local-vendor-po > section:nth-of-type(4) { display: none; }`}</style>
        <form onSubmit={submit} className={`po-edit-form mt-6 space-y-6 ${isLocalVendor ? "local-vendor-po" : ""}`}>
            <section className="hidden print:block print:rounded-none print:border-0 print:pb-4"><div className="flex items-start justify-between border-b-2 border-slate-900 pb-3"><div><h1 className="text-xl font-bold">RE-Bar Couplers India Private Limited</h1><p className="text-xs">VPO Palkwaha, Tehsil Haroli, District Una, Himachal Pradesh - 177220</p></div><div className="text-right"><h2 className="text-lg font-bold">PURCHASE ORDER</h2><p className="text-xs">Vendor copy</p></div></div></section>
            <section className="rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex items-center gap-3 border-b pb-4">
                    <div className="grid h-10 w-10 place-items-center rounded-lg bg-cyan-50 text-cyan-700">
                        <ShoppingCart className="h-5 w-5" />
                    </div>
                    <div>
                        <h2 className="font-bold">Purchase Order header</h2>
                        <p className="text-xs text-muted-foreground">Select a registered vendor to auto-fill details, or type manually.</p>
                    </div>
                </div>

                <div className="mt-5 grid items-end gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {!isLocalVendor && (
                        <Field label="Select Vendor">
                            <select
                                disabled={!admin}
                                value={currentMatchedVendor ? currentMatchedVendor.vendor_name : form.supplier || ""}
                                onChange={(e) => {
                                    const found = selectableVendors.find(v => v.vendor_name === e.target.value);
                                    if (found) applyVendorToPO(found);
                                    else if (e.target.value === "") change("supplier", "");
                                }}
                                className={inputClass}
                            >
                                {(!initialItem || !reorderVendorName) && (
                                    <option value="">-- Select Vendor to Auto-fill --</option>
                                )}
                                {selectableVendors.map(v => (
                                    <option key={v.id} value={v.vendor_name}>
                                        {v.vendor_name} {v.person_name ? `(${v.person_name})` : ""} {v.vendor_gst ? `• GST: ${v.vendor_gst}` : ""}
                                    </option>
                                ))}
                            </select>
                        </Field>
                    )}

                    <Field label="Vendor Name *">
                        <input
                            required
                            disabled={!admin}
                            list={isLocalVendor ? undefined : "store-vendor-suggestions"}
                            value={form.supplier}
                            onChange={e => isLocalVendor ? change("supplier", e.target.value) : handleSelectVendor(e.target.value)}
                            className={inputClass}
                            placeholder={isLocalVendor ? "Enter vendor name" : "Enter or select vendor name"}
                        />
                        {!isLocalVendor && (
                            <datalist id="store-vendor-suggestions">
                                {selectableVendors.map(v => (
                                    <option key={v.id} value={v.vendor_name}>
                                        {v.person_name ? `${v.person_name} · ` : ""}{v.vendor_gst || ""}
                                    </option>
                                ))}
                            </datalist>
                        )}
                    </Field>

                    <Field label="PO Number *">
                        <input
                            required
                            disabled
                            readOnly
                            value={form.order_number}
                            className={`${inputClass} cursor-not-allowed bg-slate-50`}
                            placeholder="e.g. STR/0199/21-26-27"
                            title="PO Number is auto-generated and locked"
                        />
                    </Field>


                    <Field label="PO Date *">
                        <input required disabled={!admin} type="date" value={form.po_date} onChange={e => change("po_date", e.target.value)} className={inputClass} />
                    </Field>

                    <Field label="Reference">
                        <select disabled={!admin} value={form.reference} onChange={e => change("reference", e.target.value)} className={inputClass}>
                            <option value="">Select</option>
                            <option value="Telephone">Telephone</option>
                            <option value="Email">Email</option>
                            <option value="Verbal Communication">Verbal Communication</option>
                            <option value="Repeat Order">Repeat Order</option>
                        </select>
                    </Field>

                    <Field label="Vendor Code">
                        <input disabled={!admin} value={form.vendor_code} onChange={e => change("vendor_code", e.target.value)} className={inputClass} />
                    </Field>

                    <Field label="Vendor GST No.">
                        <input readOnly value={form.vendor_gst} className={`${inputClass} cursor-not-allowed bg-slate-50`} placeholder="e.g. 02AAFCR..." />
                    </Field>

                    <Field label="Contact person / phone">
                        <input disabled={!admin} value={form.vendor_contact} onChange={e => change("vendor_contact", e.target.value)} className={inputClass} placeholder="Name - mobile number" />
                    </Field>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <Field label="Vendor Address">
                        <textarea readOnly value={form.vendor_address} className={`${inputClass} h-24 py-2 cursor-not-allowed bg-slate-50`} placeholder="Full vendor address" />
                    </Field>
                </div>
            </section>
            <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
                    <div>
                        <h2 className="font-bold">Items</h2>
                        <p className="text-xs text-muted-foreground">Item Description, Quantity, UoM, Unit Rate, Basic Amount, GST and Total Amount</p>
                    </div>
                    {admin && (
                        <div className="flex flex-wrap items-center gap-2">
                            <Button type="button" size="sm" variant="outline" onClick={() => setManageItemsOpen(true)}>
                                <Settings className="mr-1 h-3.5 w-3.5" />Manage Items
                            </Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => setManageUomOpen(true)}>
                                <Settings className="mr-1 h-3.5 w-3.5" />Manage UOM
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                    const missingGst = form.items.some(
                                        item => item.gst_rate === "" || item.gst_rate === null || item.gst_rate === undefined
                                    );
                                    if (missingGst) {
                                        toast.error("Please select GST first before adding a new item line.");
                                        return;
                                    }
                                    setForm(current => ({ ...current, items: [...current.items, emptyLine()] }));
                                }}
                            >
                                <Plus className="mr-2 h-4 w-4" />Add item line
                            </Button>
                        </div>
                    )}
                </div>

                <div className="overflow-x-auto">
                    <table data-store-no-enhance="true" className="w-full min-w-[1050px] text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                                <th className="w-14 px-4 py-3 text-center">S.No.</th>
                                <th className="min-w-[260px] px-4 py-3">Item Description</th>
                                <th className="w-24 px-4 py-3">Quantity</th>
                                <th className="w-28 px-4 py-3">UoM</th>
                                {!isFinalApproved && (
                                    <th className="w-36 px-4 py-3 text-right text-red-600 font-bold whitespace-nowrap">
                                        Last PO Price (INR)
                                    </th>
                                )}
                                <th className="w-32 px-4 py-3 text-right">Unit Rate (INR)</th>
                                <th className="w-36 px-4 py-3 text-right">Basic Amount (INR)</th>
                                <th className="w-32 px-4 py-3 text-center">GST</th>
                                <th className="w-36 px-4 py-3 text-right">Total Amount (INR)</th>
                                <th className="w-12 px-2 py-3 text-center" />
                            </tr>
                        </thead>
                        <tbody>
                            {form.items.map((line, index) => {
                                const lastPrice = findLastPoPrice(line.item_description);
                                // For re-orders: fall back to inventory rate as reference price when no PO history exists
                                const displayLastPrice = lastPrice != null
                                    ? lastPrice
                                    : (initialItem && index === 0 && Number(initialItem.rate) > 0 ? Number(initialItem.rate) : null);
                                const basicAmount = (Number(line.quantity) || 0) * (Number(line.unit_rate) || 0);
                                const lineGstPct = Number(line.gst_rate) || 0;
                                const lineTotalAmount = basicAmount + (basicAmount * lineGstPct) / 100;
                                return (
                                    <tr key={index} className="border-t">
                                        <td className="px-4 py-3 text-center text-slate-500">{index + 1}</td>
                                        <td className="px-4 py-2">
                                            <ItemCombobox
                                                value={line.item_description}
                                                onChange={(value, itemObj, sizeObj) => handleItemDescriptionChange(index, value, itemObj, sizeObj)}
                                                items={vendorFilteredItems}
                                                disabled={!admin}
                                                placeholder="Select item from master"
                                                onlySize={true}
                                            />
                                        </td>
                                        <td className="px-4 py-2">
                                            <input
                                                required
                                                disabled={!admin}
                                                type="number"
                                                min="0.01"
                                                step="0.01"
                                                value={line.quantity}
                                                onChange={e => changeLine(index, "quantity", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2"
                                            />
                                        </td>
                                        <td className="px-4 py-2">
                                            <select
                                                disabled={!admin}
                                                value={line.uom}
                                                onChange={e => changeLine(index, "uom", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 bg-white px-2 font-medium"
                                            >
                                                {currentVendorUomOptions.length > 0 ? (
                                                    currentVendorUomOptions.map(option => (
                                                        <option key={option.id || option.name} value={option.name}>
                                                            {option.name}
                                                        </option>
                                                    ))
                                                ) : (
                                                    <option value="Nos">Nos</option>
                                                )}
                                            </select>
                                        </td>
                                        {!isFinalApproved && (
                                            <td className="px-4 py-2 text-right">
                                                <div
                                                    className="h-9 w-full flex items-center justify-end rounded border border-red-200 bg-red-50/70 px-2.5 text-right font-bold text-red-600 select-none cursor-default"
                                                    title="Last PO Price (INR) - Reference only"
                                                >
                                                    {displayLastPrice != null ? money(displayLastPrice) : "N/A"}
                                                </div>
                                            </td>
                                        )}
                                        <td className="px-4 py-2">
                                            <input
                                                disabled={!admin}
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={line.unit_rate}
                                                onChange={e => changeLine(index, "unit_rate", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right"
                                            />
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium">
                                            {money(basicAmount)}
                                        </td>
                                        <td className="px-4 py-2">
                                            <select
                                                disabled={!admin}
                                                value={line.gst_rate ?? ""}
                                                onChange={e => changeLine(index, "gst_rate", e.target.value)}
                                                className="h-9 w-full rounded border border-slate-200 bg-white px-2 text-sm font-medium"
                                            >
                                                <option value="">Select GST</option>
                                                <option value="5">5%</option>
                                                <option value="18">18%</option>
                                            </select>
                                        </td>
                                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                            {money(lineTotalAmount)}
                                        </td>
                                        <td className="px-2 py-2 text-center">
                                            {admin && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() =>
                                                        setForm(current => ({
                                                            ...current,
                                                            items:
                                                                current.items.length > 1
                                                                    ? current.items.filter((_, i) => i !== index)
                                                                    : [emptyLine()],
                                                        }))
                                                    }
                                                    aria-label="Remove item"
                                                    title={form.items.length > 1 ? "Delete item line" : "Clear item line"}
                                                >
                                                    <Trash2 className="h-4 w-4 text-rose-600" />
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <div className="ml-auto grid w-full max-w-md gap-2 border-t bg-slate-50 p-5 text-sm">
                    <div className="flex justify-between">
                        <span>Total</span>
                        <span className="font-medium">{money(totals.itemsTotal)}</span>
                    </div>
                    <div className="grid grid-cols-[1fr_100px_110px_100px] items-center gap-3">
                        <span>Freight Charges</span>
                        <input
                            disabled={!admin}
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.freight_charges}
                            onChange={e => change("freight_charges", e.target.value)}
                            className="h-9 rounded border bg-white px-2 text-right"
                            placeholder="0"
                        />
                        <select
                            disabled={!admin}
                            value={form.freight_gst_type || "With GST"}
                            onChange={e => change("freight_gst_type", e.target.value)}
                            className="h-9 rounded border bg-white px-2 text-xs"
                            aria-label="GST on freight"
                        >
                            <option value="With GST">With GST</option>
                            <option value="Without GST">Without GST</option>
                        </select>
                        <span className="text-right font-medium">{money(totals.freightCharges)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span>GST on Freight ({form.freight_gst_type === "Without GST" ? "Without GST" : "18%"})</span>
                        <span className="font-medium">{money(totals.freightGst)}</span>
                    </div>
                    <div className="grid grid-cols-[1fr_130px] items-center gap-3">
                        <span>Rounded off</span>
                        <input
                            disabled={!admin}
                            type="number"
                            step="0.01"
                            value={form.round_off}
                            onChange={e => change("round_off", e.target.value)}
                            className="h-9 rounded border bg-white px-2 text-right"
                        />
                    </div>
                    <div className="mt-1 flex justify-between border-t border-slate-300 pt-3 text-base font-bold text-slate-950">
                        <span>Total Amount Incl. Taxes</span>
                        <span>{money(totals.grandTotal)}</span>
                    </div>
                    <div className="mt-3 border-t border-dashed border-slate-300 pt-3 flex gap-2 text-xs text-slate-700">
                        <span className="shrink-0 font-bold whitespace-nowrap">Indian Rupees :-</span>
                        <span className="font-medium italic">{amountInWords(totals.grandTotal)} Only</span>
                    </div>
                </div>
            </section>
            <section className="rounded-xl border bg-card p-5 shadow-sm sm:p-6"><h2 className="font-bold">Terms and conditions</h2><p className="mt-1 text-xs text-muted-foreground">Update the standard terms from the Excel format as needed.</p>                <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3 items-start">
                    <Field label="Price" className="!justify-start">
                        <input disabled={!admin} value={form.price_basis} onChange={e => change("price_basis", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Packing & Forwarding" className="!justify-start">
                        <input disabled={!admin} value={form.packing_terms} onChange={e => change("packing_terms", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Freight & Transportation" className="!justify-start">
                        <input disabled={!admin} value={form.freight_terms} onChange={e => change("freight_terms", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Insurance" className="!justify-start">
                        <input disabled={!admin} value={form.insurance_terms} onChange={e => change("insurance_terms", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Inspection" className="!justify-start">
                        <input disabled={!admin} value={form.inspection_terms} onChange={e => change("inspection_terms", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Guarantee / Warranty" className="!justify-start">
                        <input disabled={!admin} value={form.warranty_terms} onChange={e => change("warranty_terms", e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Payment Terms" className="!justify-start">
                        <input disabled={!admin} list="po-payment-terms-list" value={form.payment_terms} onChange={e => change("payment_terms", e.target.value)} className={inputClass} placeholder="e.g. 30 Days After Delivery" />
                        <datalist id="po-payment-terms-list">
                            {PAYMENT_TERM_PRESETS.map(opt => <option key={opt.value} value={opt.value} />)}
                        </datalist>
                        {admin && (
                            <div className="mt-1 flex flex-wrap gap-1">
                                {PAYMENT_TERM_PRESETS.map(preset => (
                                    <button
                                        key={preset.value}
                                        type="button"
                                        onClick={() => change("payment_terms", preset.value)}
                                        className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium leading-none transition ${form.payment_terms === preset.value ? "bg-cyan-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </Field>
                    <Field label="Additional notes" className="!justify-start">
                        <textarea disabled={!admin} value={form.notes} onChange={e => change("notes", e.target.value)} className={`${inputClass} min-h-[2.5rem] h-10 py-2 resize-y`} />
                    </Field>
                </div><Field label="Delivery" className="mt-4"><textarea disabled={!admin} value={form.delivery_terms} onChange={e => change("delivery_terms", e.target.value)} className={`${inputClass} h-20 py-2 resize-y`} placeholder="Delivery period and location" /></Field><Field label="Remark 1" className="mt-4"><textarea disabled={!admin} value={form.remark_1} onChange={e => change("remark_1", e.target.value)} className={`${inputClass} h-12 py-2`} placeholder="e.g. Steel Material`s � 10% Quantity Will Be Allowed." /></Field><Field label="Remark 2 (Red)" className="mt-4"><textarea disabled={!admin} value={form.remark_2} onChange={e => change("remark_2", e.target.value)} className={`${inputClass} h-12 py-2 border-red-300 focus:border-red-500 focus:ring-red-200 text-red-700 placeholder-red-300`} placeholder="e.g. 1. MTC to be supplied along with the Consignment." /></Field></section>
            <div className="flex flex-wrap justify-end gap-3">{onBack && <Button type="button" variant="outline" onClick={onBack}>Cancel</Button>}{admin && <Button type="submit" disabled={save.isPending}>{save.isPending ? "Sending..." : editingOrder ? "Update & Send Approval" : "Send Approval"}</Button>}</div>
        </form>
        <ItemMasterManageDialog open={manageItemsOpen} onOpenChange={setManageItemsOpen} type="STORE" />
        <UomManageDialog open={manageUomOpen} onOpenChange={setManageUomOpen} type="STORE" />
    </main>;
}




