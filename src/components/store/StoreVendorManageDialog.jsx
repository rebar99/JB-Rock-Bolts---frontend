import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Pencil, Plus, Search, Trash2, X, Tag, Phone, MapPin, FileText, CheckCircle2, XCircle, ChevronDown, Layers } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchStoreVendors, createStoreVendor, updateStoreVendor, deleteStoreVendor, fetchItemMasterList, fetchUomOptions, createUomOption, deleteUomOption } from "@/lib/api";
import { toast } from "sonner";

export default function StoreVendorManageDialog({ open, onOpenChange, vendorType = "approved" }) {
    const isCashVendor = vendorType === "cash_purchase";
    const queryClient = useQueryClient();
    const [search, setSearch] = useState("");
    const [viewMode, setViewMode] = useState("list"); // "list" | "form"
    const [editingVendor, setEditingVendor] = useState(null);

    // Form state
    const [formData, setFormData] = useState({
        vendor_name: "",
        person_name: "",
        vendor_gst: "",
        contact: "",
        address: "",
        items_supplied: [],
        uoms_supplied: [],
        status: "Active",
    });
    const [uomInput, setUomInput] = useState("");
    const [uomToDelete, setUomToDelete] = useState(null);
    const [vendorToDelete, setVendorToDelete] = useState(null);
    const [groupSelectorOpen, setGroupSelectorOpen] = useState(false); // group selector popup

    // Queries
    const { data: vendors = [], isLoading } = useQuery({
        queryKey: ["store-vendors"],
        queryFn: fetchStoreVendors,
        enabled: open,
    });

    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
        enabled: open && viewMode === "form",
    });

    const { data: uomOptions = [] } = useQuery({
        queryKey: ["uom", "STORE"],
        queryFn: () => fetchUomOptions("STORE"),
        enabled: open && viewMode === "form",
    });



    // Mutations
    const saveMutation = useMutation({
        mutationFn: (payload) =>
            editingVendor
                ? updateStoreVendor(editingVendor.id, { ...payload, vendor_type: vendorType })
                : createStoreVendor({ ...payload, vendor_type: vendorType }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-vendors"] });
            toast.success(editingVendor ? "Vendor details updated." : "Vendor added successfully.");
            closeForm();
        },
        onError: (err) => toast.error(err.message || "Failed to save vendor."),
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => deleteStoreVendor(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-vendors"] });
            toast.success("Vendor removed.");
        },
        onError: (err) => toast.error(err.message || "Failed to delete vendor."),
    });

    const createUomMutation = useMutation({
        mutationFn: (name) => createUomOption({ name }, "STORE"),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["uom", "STORE"] });
            toast.success("UOM added.");
            setUomInput("");
        },
        onError: (err) => toast.error(err.message || "Failed to add UOM."),
    });

    const deleteUomMutation = useMutation({
        mutationFn: (id) => deleteUomOption(id, "STORE"),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["uom", "STORE"] });
            toast.success("UOM deleted.");
        },
        onError: (err) => toast.error(err.message || "Failed to delete UOM."),
    });

    const handleAddUom = () => {
        const trimmed = uomInput.trim();
        if (!trimmed) return;
        if (!(formData.uoms_supplied || []).some(u => u.toLowerCase() === trimmed.toLowerCase())) {
            setFormData(prev => ({
                ...prev,
                uoms_supplied: [...(prev.uoms_supplied || []), trimmed]
            }));
        }
        if (!uomOptions.some(u => u.name.toLowerCase() === trimmed.toLowerCase())) {
            createUomMutation.mutate(trimmed);
        }
        setUomInput("");
    };



    const openCreateForm = () => {
        setEditingVendor(null);
        setFormData({
            vendor_name: "",
            person_name: "",
            vendor_gst: "",
            contact: "",
            address: "",
            items_supplied: [],
            uoms_supplied: [],
            status: "Active",
        });
        setGroupSelectorOpen(false);
        setViewMode("form");
    };

    const openEditForm = (vendor) => {
        setEditingVendor(vendor);
        setFormData({
            vendor_name: vendor.vendor_name || "",
            person_name: vendor.person_name || "",
            vendor_gst: vendor.vendor_gst || "",
            contact: vendor.contact || "",
            address: vendor.address || "",
            items_supplied: Array.isArray(vendor.items_supplied) ? [...vendor.items_supplied] : [],
            uoms_supplied: Array.isArray(vendor.uoms_supplied) ? [...vendor.uoms_supplied] : [],
            status: vendor.status || "Active",
        });
        setGroupSelectorOpen(false);
        setViewMode("form");
    };

    const closeForm = () => {
        setViewMode("list");
        setEditingVendor(null);
    };

    const handleToggleGroup = (groupName) => {
        const already = formData.items_supplied.some((x) => x.toLowerCase() === groupName.toLowerCase());
        setFormData((prev) => ({
            ...prev,
            items_supplied: already
                ? prev.items_supplied.filter((x) => x.toLowerCase() !== groupName.toLowerCase())
                : [...prev.items_supplied, groupName],
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!formData.vendor_name.trim()) {
            return toast.error("Vendor Name is required.");
        }
        saveMutation.mutate(formData);
    };

    const typeFilteredVendors = vendors.filter((v) => {
        const vt = v.vendor_type || "approved";
        return isCashVendor ? vt === "cash_purchase" : vt !== "cash_purchase";
    });

    const filteredVendors = typeFilteredVendors.filter((v) => {
        const q = search.toLowerCase();
        const groups = Array.isArray(v.items_supplied) ? v.items_supplied.join(" ") : "";
        return (
            (v.vendor_name || "").toLowerCase().includes(q) ||
            (v.person_name || "").toLowerCase().includes(q) ||
            (v.vendor_gst || "").toLowerCase().includes(q) ||
            (v.contact || "").toLowerCase().includes(q) ||
            groups.toLowerCase().includes(q)
        );
    });

    return (
    <>
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto p-6 sm:p-7">
                <DialogHeader className="border-b pb-4">
                    <div className="flex items-center justify-between pr-4">
                        <div className="flex items-center gap-2.5">
                            <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                                <Building2 className="h-5 w-5" />
                            </div>
                            <div>
                                <DialogTitle className="text-xl font-bold text-slate-900">
                                    {viewMode === "form"
                                        ? editingVendor
                                            ? isCashVendor
                                                ? "Edit Cash Purchase Vendor"
                                                : "Edit Vendor Details"
                                            : isCashVendor
                                            ? "Add Cash Purchase Vendor"
                                            : "Add Vendor Details"
                                        : isCashVendor
                                        ? "Cash Purchase Vendors"
                                        : "Vendor Details Directory"}
                                </DialogTitle>
                                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                                    {viewMode === "form"
                                        ? "Fill vendor information, GST, contact person, materials supplied and status."
                                        : isCashVendor
                                        ? "Manage Cash Purchase vendors. Vendors added here automatically appear in the Cash Purchase form."
                                        : "Manage suppliers, contacts, materials supplied and active/inactive status."}
                                </DialogDescription>
                            </div>
                        </div>

                        {viewMode === "list" ? (
                            <Button
                                onClick={openCreateForm}
                                size="sm"
                                className="bg-gradient-primary shadow-sm font-semibold"
                            >
                                <Plus className="mr-1.5 h-4 w-4" /> Add Vendor
                            </Button>
                        ) : (
                            <Button variant="outline" size="sm" onClick={closeForm}>
                                Back to List
                            </Button>
                        )}
                    </div>
                </DialogHeader>

                {viewMode === "form" ? (
                    /* ── Vendor Form ─────────────────────────────────────────── */
                    <form onSubmit={handleSubmit} className="mt-4 space-y-5">
                        <div className="grid gap-4 sm:grid-cols-2">
                            {/* Vendor Name */}
                            <div className="space-y-1 sm:col-span-2">
                                <label className="text-xs font-bold text-slate-700">
                                    Vendor Name <span className="text-rose-500">*</span>
                                </label>
                                <Input
                                    required
                                    value={formData.vendor_name}
                                    onChange={(e) => setFormData({ ...formData, vendor_name: e.target.value })}
                                    placeholder="e.g. Jindal Steel & Power Ltd."
                                    className="bg-white"
                                />
                            </div>

                            {/* Person Name (Contact Person) */}
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-700">
                                    Person Name (Contact Person)
                                </label>
                                <Input
                                    value={formData.person_name}
                                    onChange={(e) => setFormData({ ...formData, person_name: e.target.value })}
                                    placeholder="e.g. Ramesh Sharma"
                                    className="bg-white"
                                />
                            </div>

                            {/* Vendor GST No. */}
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-700">
                                    Vendor GST No.
                                </label>
                                <Input
                                    value={formData.vendor_gst}
                                    onChange={(e) => setFormData({ ...formData, vendor_gst: e.target.value.toUpperCase() })}
                                    placeholder="e.g. 02AAFCR5621L1ZG"
                                    className="bg-white uppercase"
                                />
                            </div>

                            {/* Contact Number */}
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-700">
                                    Contact (Phone / Mobile)
                                </label>
                                <Input
                                    value={formData.contact}
                                    onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
                                    placeholder="e.g. +91 9888603791"
                                    className="bg-white"
                                />
                            </div>

                            {/* Vendor Status */}
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-700">
                                    Vendor Status
                                </label>
                                <div className="flex items-center gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, status: "Active" })}
                                        className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold transition-all ${
                                            formData.status === "Active"
                                                ? "border-emerald-600 bg-emerald-50 text-emerald-700 shadow-sm"
                                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Active
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, status: "Inactive" })}
                                        className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold transition-all ${
                                            formData.status === "Inactive"
                                                ? "border-rose-600 bg-rose-50 text-rose-700 shadow-sm"
                                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                    >
                                        <XCircle className="h-3.5 w-3.5 text-rose-600" /> Inactive
                                    </button>
                                </div>
                            </div>

                            {/* Address */}
                            <div className="space-y-1 sm:col-span-2">
                                <label className="text-xs font-bold text-slate-700">
                                    Address
                                </label>
                                <textarea
                                    value={formData.address}
                                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                    rows={2}
                                    placeholder="Vendor factory or office address..."
                                    className="w-full rounded-md border border-slate-200 bg-white p-2.5 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                />
                            </div>

                            {/* Item Groups Supplied ⭐ */}
                            <div className="space-y-2 sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                                {/* Header row: label + Select Groups button */}
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                        <Layers className="h-3.5 w-3.5 text-cyan-600" />
                                        Item Groups Supplied ⭐
                                        {formData.items_supplied.length > 0 && (
                                            <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-bold text-cyan-800 ml-1">
                                                {formData.items_supplied.length} selected
                                            </span>
                                        )}
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setGroupSelectorOpen((p) => !p)}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400 bg-cyan-50 px-3 py-1.5 text-xs font-bold text-cyan-800 hover:bg-cyan-100 transition-colors shadow-sm"
                                    >
                                        <Layers className="h-3.5 w-3.5" />
                                        {groupSelectorOpen ? "Close Selector" : "Select Groups"}
                                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${groupSelectorOpen ? "rotate-180" : ""}`} />
                                    </button>
                                </div>

                                {/* Group Selector Popup — shown when button clicked */}
                                {groupSelectorOpen && (
                                    <div className="rounded-lg border border-cyan-200 bg-white shadow-md mt-1 max-h-56 overflow-y-auto">
                                        {itemMasterList.length === 0 ? (
                                            <p className="p-3 text-xs italic text-slate-400">Loading groups...</p>
                                        ) : (
                                            itemMasterList.map((group) => {
                                                const isSelected = formData.items_supplied.some(
                                                    (x) => x.toLowerCase() === group.name.toLowerCase()
                                                );
                                                const sizes = Array.isArray(group.sizes) ? group.sizes : [];
                                                return (
                                                    <button
                                                        key={group.id}
                                                        type="button"
                                                        onClick={() => handleToggleGroup(group.name)}
                                                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors border-b border-slate-100 last:border-0 ${
                                                            isSelected
                                                                ? "bg-cyan-50 text-cyan-900 font-bold"
                                                                : "hover:bg-slate-50 text-slate-700 font-medium"
                                                        }`}
                                                    >
                                                        <span className="flex items-center gap-2">
                                                            {isSelected && <Check className="h-3.5 w-3.5 text-cyan-600 shrink-0" />}
                                                            {!isSelected && <span className="h-3.5 w-3.5 shrink-0" />}
                                                            {group.name}
                                                        </span>
                                                        <span className="text-[10px] text-slate-400 shrink-0">
                                                            {sizes.length} items
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                )}

                                {/* Selected groups as chips + their items */}
                                {formData.items_supplied.length > 0 ? (
                                    <div className="space-y-2 pt-1">
                                        {formData.items_supplied.map((grpName) => {
                                            const groupData = itemMasterList.find(
                                                (g) => g.name.toLowerCase() === grpName.toLowerCase()
                                            );
                                            const sizes = groupData && Array.isArray(groupData.sizes) ? groupData.sizes : [];
                                            return (
                                                <div key={grpName} className="rounded-lg border border-cyan-200 bg-white overflow-hidden">
                                                    {/* Group header chip */}
                                                    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-cyan-50 border-b border-cyan-100">
                                                        <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-900">
                                                            <Layers className="h-3 w-3 text-cyan-600" />
                                                            {grpName}
                                                            <span className="text-[10px] font-normal text-cyan-700">({sizes.length} items)</span>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleGroup(grpName)}
                                                            className="rounded-full hover:bg-cyan-200/80 p-0.5 text-cyan-700 transition-colors"
                                                            title="Remove this group"
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                    {/* Items/sizes below */}
                                                    <div className="px-3 py-2">
                                                        {sizes.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1">
                                                                {sizes.map((sz, si) => (
                                                                    <span
                                                                        key={si}
                                                                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 font-medium"
                                                                    >
                                                                        {sz.size || sz}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <p className="text-[11px] italic text-slate-400">No items in this group yet.</p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-xs italic text-slate-400 pt-1">No item groups selected yet — click "Select Groups" to assign groups to this vendor.</p>
                                )}
                            </div>
                        </div>
{/* UOM Supplied */}
                        <div className="space-y-3 sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                        <Tag className="h-3.5 w-3.5 text-cyan-600" />
                                        UOM (Units of Measure) Supplied
                                    </label>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                        Select which UOM(s) this vendor uses (e.g. Nos, Kg, MT).
                                    </p>
                                </div>
                                <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-[11px] font-bold text-cyan-800">
                                    {(formData.uoms_supplied || []).length} uom{(formData.uoms_supplied || []).length === 1 ? "" : "s"} selected
                                </span>
                            </div>

                            {/* Currently Selected UOMs for this Vendor */}
                            {(formData.uoms_supplied || []).length > 0 ? (
                                <div>
                                    <span className="text-[11px] font-semibold text-slate-700">Selected for this Vendor:</span>
                                    <div className="flex flex-wrap gap-1.5 pt-1.5">
                                        {(formData.uoms_supplied || []).map((uomName, idx) => (
                                            <span
                                                key={idx}
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-900 shadow-2xs"
                                            >
                                                {uomName}
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData(prev => ({
                                                        ...prev,
                                                        uoms_supplied: (prev.uoms_supplied || []).filter((_, i) => i !== idx)
                                                    }))}
                                                    className="rounded-full hover:bg-cyan-200 p-0.5 text-cyan-700 hover:text-rose-600 transition-colors cursor-pointer"
                                                    title={`Remove "${uomName}" from this vendor`}
                                                >
                                                    <X className="h-3 w-3" />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs italic text-slate-400">No UOM selected yet for this vendor — click buttons below to select.</p>
                            )}

                            {/* Master UOM Buttons with select & delete */}
                            {uomOptions.length > 0 && (
                                <div className="pt-2 border-t border-slate-200/70">
                                    <span className="text-[11px] font-semibold text-slate-600">Click to add/remove for this vendor:</span>
                                    <div className="flex flex-wrap gap-1.5 pt-1.5">
                                        {uomOptions.map((uom) => {
                                            const isSelected = (formData.uoms_supplied || []).some(x => x.toLowerCase() === uom.name.toLowerCase());
                                            return (
                                                <span
                                                    key={uom.id}
                                                    className={`inline-flex items-center gap-1 rounded-lg border text-xs font-semibold transition-all ${
                                                        isSelected
                                                            ? "border-cyan-600 bg-cyan-50 text-cyan-900"
                                                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                uoms_supplied: isSelected
                                                                    ? (prev.uoms_supplied || []).filter(u => u.toLowerCase() !== uom.name.toLowerCase())
                                                                    : [...(prev.uoms_supplied || []), uom.name],
                                                            }));
                                                        }}
                                                        className="px-2.5 py-1 cursor-pointer outline-none font-medium"
                                                    >
                                                        {isSelected ? `✓ ${uom.name}` : `+ ${uom.name}`}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setUomToDelete(uom);
                                                        }}
                                                        className="pr-1.5 text-slate-300 hover:text-rose-600 transition-colors cursor-pointer"
                                                        title={`Delete "${uom.name}" from master`}
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Add Custom UOM inline */}
                            <div className="flex gap-2 pt-2 items-center">
                                <Input
                                    value={uomInput}
                                    onChange={(e) => setUomInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            handleAddUom();
                                        }
                                    }}
                                    placeholder="Add custom UOM (e.g. MT, Kg)..."
                                    className="bg-white h-8 text-xs max-w-xs"
                                />
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={handleAddUom}
                                    disabled={!uomInput.trim()}
                                    className="h-8 text-xs font-semibold shrink-0"
                                >
                                    <Plus className="mr-1 h-3.5 w-3.5" /> Add to Vendor
                                </Button>
                            </div>
                        </div>

                        {/* Footer buttons */}
                        <div className="flex justify-end gap-2.5 pt-4 border-t">
                            <Button type="button" variant="outline" onClick={closeForm}>
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={saveMutation.isPending}
                                className="bg-gradient-primary font-bold shadow-md"
                            >
                                {saveMutation.isPending ? "Saving..." : editingVendor ? "Update Vendor" : "Save Vendor"}
                            </Button>
                        </div>
                    </form>
                ) : (
                    /* ── Vendor Directory List ─────────────────────────────────── */
                    <div className="mt-4 space-y-4">
                        {/* Search & Stat bar */}
                        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                            <div className="relative flex-1">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search vendor, contact person, GST or material..."
                                    className="pl-9 bg-slate-50"
                                />
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                                    Total: {typeFilteredVendors.length}
                                </span>
                                <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                                    Active: {typeFilteredVendors.filter((v) => v.status === "Active").length}
                                </span>
                            </div>
                        </div>

                        {/* Vendors Table */}
                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b bg-slate-50 font-bold uppercase tracking-wider text-slate-500">
                                    <tr>
                                        <th className="px-4 py-3">Vendor Name</th>
                                        <th className="px-4 py-3">Person / Contact</th>
                                        <th className="px-4 py-3">GST No.</th>
                                        <th className="px-4 py-3">Item Groups Supplied</th>
                                        <th className="px-3 py-3 text-center">Status</th>
                                        <th className="px-3 py-3 text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {isLoading ? (
                                        <tr>
                                            <td colSpan={6} className="p-8 text-center text-slate-400">
                                                Loading vendors...
                                            </td>
                                        </tr>
                                    ) : filteredVendors.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="p-10 text-center text-slate-400">
                                                <Building2 className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                                                {search ? "No vendors match your search." : "No vendor details added yet. Click '+ Add Vendor' to add your first vendor."}
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredVendors.map((vendor) => {
                                            const items = Array.isArray(vendor.items_supplied) ? vendor.items_supplied : [];
                                            const isActive = vendor.status === "Active";
                                            return (
                                                <tr key={vendor.id} className="hover:bg-slate-50/80 transition-colors">
                                                    <td className="px-4 py-3.5">
                                                        <p className="font-bold text-slate-900 text-sm">{vendor.vendor_name}</p>
                                                        {vendor.address && (
                                                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5" title={vendor.address}>
                                                                {vendor.address}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3.5">
                                                        <p className="font-semibold text-slate-800">{vendor.person_name || "—"}</p>
                                                        <p className="text-[11px] text-slate-500 mt-0.5">{vendor.contact || "—"}</p>
                                                    </td>
                                                    <td className="px-4 py-3.5 font-medium text-slate-700">
                                                        {vendor.vendor_gst || "—"}
                                                    </td>
                                                    <td className="px-4 py-3.5 max-w-[280px]">
                                                        {items.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1">
                                                                {items.slice(0, 4).map((m, idx) => (
                                                                    <span
                                                                        key={idx}
                                                                        className="rounded-md bg-cyan-50 border border-cyan-200 px-2 py-0.5 text-[10px] font-bold text-cyan-800"
                                                                    >
                                                                        {m}
                                                                    </span>
                                                                ))}
                                                                {items.length > 4 && (
                                                                    <span className="rounded bg-cyan-100 px-1.5 py-0.5 text-[10px] font-bold text-cyan-800" title={items.slice(4).join(", ")}>
                                                                        +{items.length - 4} more
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-slate-400 italic text-[11px]">No groups assigned</span>
                                                        )}
                                                        {Array.isArray(vendor.uoms_supplied) && vendor.uoms_supplied.length > 0 && (
                                                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                                                <span className="text-[10px] text-slate-500 font-semibold">UOM:</span>
                                                                {vendor.uoms_supplied.map((u, i) => (
                                                                    <span key={i} className="rounded bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 text-[10px] font-bold text-cyan-800">
                                                                        {u}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-3.5 text-center">
                                                        <span
                                                            className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                                                isActive
                                                                    ? "bg-emerald-100 text-emerald-800"
                                                                    : "bg-slate-100 text-slate-600"
                                                            }`}
                                                        >
                                                            {vendor.status || "Active"}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-3.5 text-center">
                                                        <div className="flex items-center justify-center gap-1">
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-slate-600 hover:text-cyan-700"
                                                                onClick={() => openEditForm(vendor)}
                                                                title="Edit Vendor"
                                                            >
                                                                <Pencil className="h-3.5 w-3.5" />
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                                                onClick={() => setVendorToDelete(vendor)}
                                                                title="Delete Vendor"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>

                {/* Custom Confirmation Dialog for Deleting UOM */}
        <Dialog open={!!uomToDelete} onOpenChange={(open) => !open && setUomToDelete(null)}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold">Delete UOM Option</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-slate-600 mt-1">
                    Are you sure you want to delete <strong className="text-slate-900 font-semibold">"{uomToDelete?.name}"</strong> from master?
                </p>
                <div className="flex justify-end gap-2 mt-4 pt-2">
                    <Button variant="outline" size="sm" onClick={() => setUomToDelete(null)}>
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        size="sm"
                        disabled={deleteUomMutation.isPending}
                        onClick={() => {
                            if (uomToDelete) {
                                deleteUomMutation.mutate(uomToDelete.id);
                                setFormData(prev => ({
                                    ...prev,
                                    uoms_supplied: (prev.uoms_supplied || []).filter(u => u !== uomToDelete.name)
                                }));
                                setUomToDelete(null);
                            }
                        }}
                    >
                        {deleteUomMutation.isPending ? "Deleting..." : "Delete"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>

        {/* Custom Confirmation Dialog for Deleting Vendor */}
        <Dialog open={!!vendorToDelete} onOpenChange={(open) => !open && setVendorToDelete(null)}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold">Delete Vendor</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-slate-600 mt-1">
                    Are you sure you want to delete vendor <strong className="text-slate-900 font-semibold">"{vendorToDelete?.vendor_name}"</strong>?
                </p>
                <div className="flex justify-end gap-2 mt-4 pt-2">
                    <Button variant="outline" size="sm" onClick={() => setVendorToDelete(null)}>
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        size="sm"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                            if (vendorToDelete) {
                                deleteMutation.mutate(vendorToDelete.id);
                                setVendorToDelete(null);
                            }
                        }}
                    >
                        {deleteMutation.isPending ? "Deleting..." : "Delete"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    </>
    );
}
