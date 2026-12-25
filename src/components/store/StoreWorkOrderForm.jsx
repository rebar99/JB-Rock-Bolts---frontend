import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, ClipboardList, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    createStoreWorkOrder,
    fetchStoreVendors,
    fetchStoreWOSequenceConfig,
    updateStoreWorkOrder,
} from "@/lib/api";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";
import { DEFAULT_HYDRA_TERMS, formatNumber } from "@/components/store/StoreWorkOrderSheet";
import { amountInWords } from "@/components/store/PurchaseOrderSheet";
import { toast } from "sonner";

const inputClass =
    "mt-1.5 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";

const Field = ({ label, children, className = "" }) => (
    <div className={`flex flex-col justify-end text-sm font-medium text-slate-700 ${className}`}>
        <label className="text-xs font-semibold text-slate-700 min-h-[1.25rem] flex items-end">{label}</label>
        {children}
    </div>
);

const DEFAULT_LOCATION =
    "RE-Bar Couplers India Private Limited (VPO Palkwaha Tehsil, Haroli District, Una, Himachal Pradesh -177220)";

const emptyLine = () => ({ description: "As Per Requirement", quantity: "", rate: "", amount: "", gst_rate: "" });

const getInitialWoLineGst = (item, order) => {
    if (item?.gst_rate != null && Number(item.gst_rate) > 0) return String(Number(item.gst_rate));
    if (order?.gst_rate === 5 || order?.gst_rate === 18) return String(order.gst_rate);
    return "";
};

export default function StoreWorkOrderForm({ orders = [], editingOrder = null, onBack, backLabel = "WO List" }) {
    const queryClient = useQueryClient();
    const { data: vendorList = [] } = useQuery({ queryKey: ["store-vendors"], queryFn: fetchStoreVendors });
    const { data: seqConfigs = [] } = useQuery({
        queryKey: ["store-wo-sequence-config"],
        queryFn: fetchStoreWOSequenceConfig,
    });

    const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

    const [company, setCompany] = useState(editingOrder?.company || "RE-Bar Couplers India Private Limited");
    const [title, setTitle] = useState(editingOrder?.title || "");
    const [orderNumber, setOrderNumber] = useState(editingOrder?.order_number || "");
    const [woDate, setWoDate] = useState(editingOrder?.wo_date || todayStr);

    const [vendorName, setVendorName] = useState(editingOrder?.vendor_name || "");
    const [vendorContact, setVendorContact] = useState(editingOrder?.vendor_contact || "");
    const [vendorAddress, setVendorAddress] = useState(editingOrder?.vendor_address || "");
    const [vendorGst, setVendorGst] = useState(editingOrder?.vendor_gst || "");
    const [quotationRef, setQuotationRef] = useState(editingOrder?.quotation_ref || "");

    const [hydraCapacity, setHydraCapacity] = useState(editingOrder?.hydra_capacity || "");
    const [vehicleRegNo, setVehicleRegNo] = useState(editingOrder?.vehicle_reg_no || "");
    const [operatorName, setOperatorName] = useState(editingOrder?.operator_name || "");
    const [scope, setScope] = useState(editingOrder?.scope || "");
    const [workLocation, setWorkLocation] = useState(editingOrder?.work_location || DEFAULT_LOCATION);
    const [workStartDate, setWorkStartDate] = useState(editingOrder?.work_start_date || todayStr);
    const [completionDate, setCompletionDate] = useState(editingOrder?.completion_date || "");
    const [paymentTerms, setPaymentTerms] = useState(editingOrder?.payment_terms || "Monthly");

    const [gstRate, setGstRate] = useState(editingOrder?.gst_rate ?? 0);
    const [freightCharges, setFreightCharges] = useState(editingOrder?.freight_charges ?? 0);
    const [lines, setLines] = useState(() =>
        editingOrder?.items?.length
            ? editingOrder.items.map(i => ({
                  description: i.description || "",
                  quantity: i.quantity ?? "",
                  rate: i.rate ?? "",
                  amount: i.amount ?? "",
                  gst_rate: getInitialWoLineGst(i, editingOrder),
              }))
            : [emptyLine()]
    );
    const [terms, setTerms] = useState(() =>
        editingOrder?.terms_conditions?.length ? editingOrder.terms_conditions : [...DEFAULT_HYDRA_TERMS]
    );

    // Auto-suggest next WO number for new work orders
    useEffect(() => {
        if (editingOrder) return;
        const cfg = (seqConfigs || []).find(c => c.company === company);
        if (cfg) {
            setOrderNumber(`${cfg.prefix || ""}${String(cfg.next_number).padStart(2, "0")}`);
        } else {
            const count = (orders || []).filter(o => (o.company || "RE-Bar Couplers India Private Limited") === company).length;
            setOrderNumber(String(count + 1).padStart(2, "0"));
        }
    }, [company, seqConfigs, orders, editingOrder]);

    const handleVendorSelect = (selectedName) => {
        setVendorName(selectedName);
        const match = (vendorList || []).find(
            v => (v.vendor_name || v.name || "").trim().toLowerCase() === selectedName.trim().toLowerCase()
        );
        if (match) {
            const vName = match.vendor_name || match.name;
            const contact = match.vendor_contact || match.contact_number || match.phone || match.contact;
            const gst = match.vendor_gst || match.gst_number || match.gst;
            if (contact) setVendorContact(contact);
            if (match.address || match.vendor_address) setVendorAddress(match.address || match.vendor_address);
            if (gst) setVendorGst(gst);
            if (!operatorName && vName) setOperatorName(vName);
        }
    };

    const updateLine = (idx, key, val) => {
        setLines(prev =>
            prev.map((row, i) => {
                if (i !== idx) return row;
                const next = { ...row, [key]: val };
                if (key === "quantity" || key === "rate") {
                    const q = Number(next.quantity);
                    const r = Number(next.rate);
                    if (next.quantity !== "" && next.rate !== "" && !isNaN(q) && !isNaN(r)) {
                        next.amount = String(Math.round(q * r * 100) / 100);
                    }
                }
                return next;
            })
        );
    };

    const basicAmount = useMemo(
        () => lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0),
        [lines]
    );
    const gstAmount = useMemo(
        () => Math.round(lines.reduce((sum, l) => sum + ((Number(l.amount) || 0) * (Number(l.gst_rate) || 0)) / 100, 0) * 100) / 100,
        [lines]
    );
    const freightNum = Number(freightCharges || 0) || 0;
    const totalAmount = useMemo(
        () => Math.round((basicAmount + gstAmount + freightNum) * 100) / 100,
        [basicAmount, gstAmount, freightNum]
    );

    const saveMutation = useMutation({
        mutationFn: (payload) =>
            editingOrder ? updateStoreWorkOrder(editingOrder.id, payload) : createStoreWorkOrder(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-work-orders"] });
            queryClient.invalidateQueries({ queryKey: ["my-pending-wo-approvals"] });
            queryClient.invalidateQueries({ queryKey: ["store-wo-sequence-config"] });
            toast.success(editingOrder ? "Work Order updated." : "Work Order created.");
            onBack?.();
        },
        onError: (err) => toast.error(err.message || "Failed to save Work Order."),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!vendorName.trim()) {
            toast.error("Vendor Name is required.");
            return;
        }
        const activeLines = lines.filter(l => l.description.trim() || Number(l.amount) > 0);
        if (!activeLines.length) {
            toast.error("Add at least one work & rate row.");
            return;
        }
        if (activeLines.some(l => l.gst_rate === "" || l.gst_rate === null || l.gst_rate === undefined || ![5, 18].includes(Number(l.gst_rate)))) {
            toast.error("Please select GST (5% or 18%) for every item line.");
            return;
        }
        const cleanedLines = activeLines.map(l => ({
            description: l.description.trim() || "As Per Requirement",
            quantity: l.quantity === "" || l.quantity == null ? null : Number(l.quantity),
            rate: l.rate === "" || l.rate == null ? null : Number(l.rate),
            amount: Number(l.amount) || 0,
            gst_rate: Number(l.gst_rate) || 0,
        }));
        saveMutation.mutate({
            order_number: orderNumber.trim() || null,
            title: title.trim() || "HYDRA WORK ORDER",
            company,
            wo_date: woDate || null,
            vendor_name: vendorName.trim(),
            vendor_contact: vendorContact.trim() || null,
            vendor_address: vendorAddress.trim() || null,
            vendor_gst: vendorGst.trim() || "N/A",
            quotation_ref: quotationRef.trim() || null,
            hydra_capacity: hydraCapacity.trim() || null,
            vehicle_reg_no: vehicleRegNo.trim() || null,
            operator_name: operatorName.trim() || null,
            scope: scope.trim() || null,
            work_location: workLocation.trim() || null,
            work_start_date: workStartDate || null,
            completion_date: completionDate || null,
            completion_periods: null,
            payment_terms: paymentTerms.trim() || "Monthly",
            gst_rate: Number(gstRate) || 0,
            freight_charges: Number(freightCharges) || 0,
            terms_conditions: terms.map(t => t.trim()).filter(Boolean),
            items: cleanedLines,
        });
    };

    const isJBEC = (company || "").toLowerCase().includes("jbec");

    return (
        <main className="mx-auto max-w-7xl p-5 sm:p-8">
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
                                <h1 className="text-2xl font-extrabold text-red-700 sm:text-3xl">
                                    RE-Bar Couplers India Private Limited
                                </h1>
                                <p className="mt-1 font-semibold text-slate-800">
                                    VPO Palkwaha, Tehsil Haroli, District Una, Himachal Pradesh - 177220
                                </p>
                                <p className="font-semibold text-slate-800">
                                    HO: 10 A&amp;B, Block 23, Industrial Area, Nangal Jarialan, Distt. Una - 177212
                                </p>
                                <p className="mt-1 text-sm font-semibold text-slate-700">
                                    Cell: +91 9888603791 · seema@jbengineeringcorporation.com
                                </p>
                                <p className="text-sm font-semibold text-slate-700">
                                    www.jbengineeringcorporation.com · GST No. 02AAFCR5621L1ZG
                                </p>
                            </div>
                        </div>
                    )}
                    <div className="flex shrink-0 gap-2">
                        {onBack && (
                            <Button type="button" variant="outline" onClick={onBack}>
                                <ArrowLeft className="mr-2 h-4 w-4" />
                                {backLabel}
                            </Button>
                        )}
                    </div>
                </div>
                <div className="mt-5 border-t pt-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-700">Vendor document</p>
                    <h2 className="mt-1 text-3xl font-bold text-slate-950">
                        {editingOrder ? `Edit Work Order (${editingOrder.order_number})` : "Create Work Order"}
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                        Enter the vendor details, Hydra / machine details, work &amp; rate lines, totals and terms to create the work order.
                    </p>
                </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-6">
                <section className="rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-3 border-b pb-4">
                        <div className="grid h-10 w-10 place-items-center rounded-lg bg-cyan-50 text-cyan-700">
                            <ClipboardList className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="font-bold">Work Order header</h2>
                            <p className="text-xs text-muted-foreground">
                                Select a registered vendor to auto-fill details, or type manually.
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 grid items-end gap-4 md:grid-cols-2 lg:grid-cols-3">
                        <Field label="Company">
                            <div className="relative">
                                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <select
                                    value={company}
                                    onChange={e => setCompany(e.target.value)}
                                    className={`${inputClass} pl-9`}
                                >
                                    <option value="RE-Bar Couplers India Private Limited">
                                        RE-Bar Couplers India Private Limited
                                    </option>
                                    <option value="JBEC Construction India Private Limited">
                                        JBEC Construction India Private Limited
                                    </option>
                                </select>
                            </div>
                        </Field>
                        <Field label="Work Order Title">
                            <input
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                className={inputClass}
                            />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Work Order No. *">
                                <input
                                    required
                                    readOnly
                                    disabled
                                    value={orderNumber}
                                    className={`${inputClass} bg-slate-100 text-slate-600 cursor-not-allowed`}
                                    placeholder="01"
                                />
                            </Field>
                            <Field label="WO Date *">
                                <input
                                    type="date"
                                    value={woDate}
                                    onChange={e => setWoDate(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                        </div>
                    </div>

                    {/* 1. Vendor Details */}
                    <div className="mt-6 border-t pt-5">
                        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                            1. Vendor Details
                        </h3>
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            <Field label="Vendor Name *">
                                <input
                                    required
                                    value={vendorName}
                                    onChange={e => setVendorName(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Contact No.">
                                <input
                                    value={vendorContact}
                                    onChange={e => setVendorContact(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="GST No.">
                                <input
                                    value={vendorGst}
                                    onChange={e => setVendorGst(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Address" className="md:col-span-2 lg:col-span-3">
                                <textarea
                                    rows={2}
                                    value={vendorAddress}
                                    onChange={e => setVendorAddress(e.target.value)}
                                    className="mt-1.5 w-full resize rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                />
                            </Field>
                            <Field label="Quotation Ref." className="md:col-span-2 lg:col-span-3">
                                <input
                                    value={quotationRef}
                                    onChange={e => setQuotationRef(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                        </div>
                    </div>
                </section>

                    {/* 2. Work Details */}
                    <section className="rounded-lg border border-slate-200 p-4">
                        <h2 className="mb-3 rounded bg-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white">
                            2. Work Details
                        </h2>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Project">
                                <input
                                    value={hydraCapacity}
                                    onChange={e => setHydraCapacity(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Vehicle Registration No.">
                                <input
                                    value={vehicleRegNo}
                                    onChange={e => setVehicleRegNo(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Operator Name" className="sm:col-span-2">
                                <input
                                    value={operatorName}
                                    onChange={e => setOperatorName(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Scope" className="sm:col-span-2">
                                <input
                                    value={scope}
                                    onChange={e => setScope(e.target.value)}
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Work Location" className="sm:col-span-2">
                                <textarea
                                    rows={2}
                                    value={workLocation}
                                    onChange={e => setWorkLocation(e.target.value)}
                                    className="mt-1.5 w-full resize rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                    placeholder="Work location (drag corner to resize)"
                                />
                            </Field>
                            <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-3">
                                <Field label="Work Start Date">
                                    <input
                                        type="date"
                                        value={workStartDate}
                                        onChange={e => setWorkStartDate(e.target.value)}
                                        className={inputClass}
                                    />
                                </Field>
                                <Field label="Completion Date">
                                    <input
                                        type="date"
                                        value={completionDate}
                                        onChange={e => setCompletionDate(e.target.value)}
                                        className={inputClass}
                                    />
                                </Field>
                                <Field label="Payment Terms">
                                    <input
                                        value={paymentTerms}
                                        onChange={e => setPaymentTerms(e.target.value)}
                                        className={inputClass}
                                        placeholder="Monthly"
                                    />
                                </Field>
                            </div>
                        </div>
                    </section>

                    {/* 3. Work & Rate Details */}
                    <section className="rounded-lg border border-slate-200 p-4">
                        <div className="mb-3 flex items-center justify-between rounded bg-slate-700 px-3 py-1.5 text-white">
                            <h2 className="text-xs font-bold uppercase tracking-wider">3. Work &amp; Rate Details</h2>
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="h-6 px-2 text-xs"
                                onClick={() => {
                                    const missingGst = lines.some(
                                        l => l.gst_rate === "" || l.gst_rate === null || l.gst_rate === undefined
                                    );
                                    if (missingGst) {
                                        toast.error("Please select GST first before adding a new item line.");
                                        return;
                                    }
                                    setLines(prev => [...prev, emptyLine()]);
                                }}
                            >
                                <Plus className="mr-1 h-3 w-3" /> Add Row
                            </Button>
                        </div>

                        <div className="overflow-x-auto">
                            <table data-store-no-enhance="true" className="w-full text-sm">
                                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                                    <tr>
                                        <th className="w-14 p-2 text-center">Sr.</th>
                                        <th className="p-2 text-left">Description</th>
                                        <th className="w-24 p-2 text-center">Qty.</th>
                                        <th className="w-28 p-2 text-right">Rate (₹)</th>
                                        <th className="w-36 p-2 text-right">Basic Amount (₹)</th>
                                        <th className="w-32 p-2 text-center">GST</th>
                                        <th className="w-36 p-2 text-right">Total Amount (₹)</th>
                                        <th className="w-10 p-2" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {lines.map((line, idx) => {
                                        const basic = Number(line.amount) || 0;
                                        const gstPct = Number(line.gst_rate) || 0;
                                        const lineTotal = basic + (basic * gstPct) / 100;
                                        return (
                                        <tr key={idx}>
                                            <td className="p-2 text-center text-slate-500">{idx + 1}</td>
                                            <td className="p-2">
                                                <input
                                                    required
                                                    value={line.description}
                                                    onChange={e => updateLine(idx, "description", e.target.value)}
                                                    className="h-9 w-full rounded border px-2.5 text-sm"
                                                    placeholder="As Per Requirement"
                                                />
                                            </td>
                                            <td className="p-2">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    value={line.quantity}
                                                    onChange={e => updateLine(idx, "quantity", e.target.value)}
                                                    className="h-9 w-full rounded border px-2 text-center text-sm"
                                                    placeholder="Optional"
                                                />
                                            </td>
                                            <td className="p-2">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    value={line.rate}
                                                    onChange={e => updateLine(idx, "rate", e.target.value)}
                                                    className="h-9 w-full rounded border px-2 text-right text-sm"
                                                    placeholder="Optional"
                                                />
                                            </td>
                                            <td className="p-2">
                                                <input
                                                    required
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={line.amount}
                                                    onChange={e => updateLine(idx, "amount", e.target.value)}
                                                    className="h-9 w-full rounded border px-2 text-right text-sm font-semibold"
                                                />
                                            </td>
                                            <td className="p-2">
                                                <select
                                                    value={line.gst_rate ?? ""}
                                                    onChange={e => updateLine(idx, "gst_rate", e.target.value)}
                                                    className="h-9 w-full rounded border bg-white px-2 text-sm font-medium"
                                                >
                                                    <option value="">Select GST</option>
                                                    <option value="5">5%</option>
                                                    <option value="18">18%</option>
                                                </select>
                                            </td>
                                            <td className="p-2 text-right font-semibold text-slate-900">
                                                ₹{formatNumber(lineTotal)}
                                            </td>
                                            <td className="p-2 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setLines(prev =>
                                                            prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyLine()]
                                                        )
                                                    }
                                                    className="text-rose-500 hover:text-rose-700"
                                                    aria-label="Remove item"
                                                    title={lines.length > 1 ? "Delete row" : "Clear row"}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </td>
                                        </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="mt-4 flex flex-col items-end gap-2 border-t pt-3 text-sm">
                            <div className="flex w-full max-w-xs justify-between">
                                <span className="font-semibold text-slate-600">Basic Amount:</span>
                                <span className="font-bold">₹{formatNumber(basicAmount)}</span>
                            </div>
                            <div className="flex w-full max-w-xs justify-between text-slate-600">
                                <span>GST Amount:</span>
                                <span>₹{formatNumber(gstAmount)}</span>
                            </div>
                            <div className="flex w-full max-w-xs items-center justify-between gap-3">
                                <span className="font-semibold text-slate-600">Freight Charges (₹):</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={freightCharges}
                                    onChange={e => setFreightCharges(e.target.value)}
                                    className="h-8 w-24 rounded border px-2 text-right text-sm"
                                />
                            </div>
                            <div className="flex w-full max-w-xs justify-between border-t pt-2 text-base font-extrabold text-slate-900">
                                <span>Total Amount:</span>
                                <span>₹{formatNumber(totalAmount)}</span>
                            </div>
                            <div className="flex w-full max-w-md justify-end gap-2 pt-1 text-xs text-slate-700">
                                <span className="shrink-0 font-bold whitespace-nowrap">Amount in Words:</span>
                                <span className="font-medium italic text-right">{amountInWords(totalAmount)} Only</span>
                            </div>
                        </div>
                    </section>

                    {/* 4. Terms & Conditions */}
                    <section className="rounded-lg border border-slate-200 p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded bg-slate-700 px-3 py-1.5 text-white">
                            <h2 className="text-xs font-bold uppercase tracking-wider">4. Terms &amp; Conditions</h2>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-6 px-2 text-xs"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setTerms([...DEFAULT_HYDRA_TERMS]);
                                        toast.success("Terms & Conditions reset to default.");
                                    }}
                                >
                                    <RotateCcw className="mr-1 h-3 w-3" /> Reset Default
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-6 px-2 text-xs"
                                    onClick={() => setTerms(prev => [...prev, ""])}
                                >
                                    <Plus className="mr-1 h-3 w-3" /> Add Term
                                </Button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {terms.map((term, idx) => (
                                <div key={idx} className="flex items-start gap-2">
                                    <span className="mt-2 w-6 shrink-0 text-right text-xs font-bold text-slate-500">
                                        {idx + 1}.
                                    </span>
                                    <textarea
                                        rows={term.length > 130 ? 3 : 1}
                                        value={term}
                                        onChange={e =>
                                            setTerms(prev => prev.map((t, i) => (i === idx ? e.target.value : t)))
                                        }
                                        className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-cyan-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setTerms(prev => prev.filter((_, i) => i !== idx))}
                                        className="mt-2 text-rose-500 hover:text-rose-700"
                                        title="Remove term"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </section>

                    <div className="flex justify-end gap-3 border-t pt-4">
                        <Button type="button" variant="outline" onClick={onBack}>
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saveMutation.isPending}
                            className="bg-gradient-primary px-6 shadow-elegant hover:opacity-90"
                        >
                            {saveMutation.isPending
                                ? "Saving..."
                                : editingOrder
                                  ? "Update & Resubmit Work Order"
                                  : "Submit Work Order"}
                        </Button>
                    </div>
                </form>
        </main>
    );
}
