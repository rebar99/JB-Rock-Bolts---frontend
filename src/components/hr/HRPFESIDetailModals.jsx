import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck, HeartPulse, Loader2, Eye, EyeOff, AlertCircle } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    fetchPFESIEmployees,
    createPFDetail,
    updatePFDetail,
    fetchPFDetail,
    createESIDetail,
    updateESIDetail,
    fetchESIDetail,
} from "@/lib/api";

const GENDERS = ["Male", "Female", "Other"];

const emptyPF = {
    employee_id: "",
    uan_number: "",
    employee_name: "",
    employee_code: "",
    date_of_birth: "",
    aadhaar_number: "",
    gender: "",
    father_or_husband_name: "",
    mobile: "",
    date_of_joining: "",
    pf_applicable: true,
};

const emptyESI = {
    employee_id: "",
    ip_number: "",
    uan_number: "",
    employee_name: "",
    employee_code: "",
    date_of_birth: "",
    aadhaar_number: "",
    gender: "",
    father_or_husband_name: "",
    mobile: "",
    date_of_joining: "",
    esi_applicable: true,
    family_nominee_details: "",
};

function sanitizeAadhaarInput(val) {
    if (!val) return "";
    return val.replace(/\D/g, "").slice(0, 12);
}

export function PFDetailModal({ open, onOpenChange, editId = null, onSaved }) {
    const qc = useQueryClient();
    const isEdit = Boolean(editId);
    const [form, setForm] = useState(emptyPF);
    const [showAadhaar, setShowAadhaar] = useState(false);

    const { data: employees = [], isLoading: loadingEmps } = useQuery({
        queryKey: ["hr-pf-esi-employees"],
        queryFn: fetchPFESIEmployees,
        enabled: open,
    });

    const { data: existing, isLoading: loadingExisting } = useQuery({
        queryKey: ["hr-pf-detail", editId],
        queryFn: () => fetchPFDetail(editId),
        enabled: open && isEdit,
    });

    useEffect(() => {
        if (!open) {
            setShowAadhaar(false);
            return;
        }
        if (isEdit && existing) {
            setForm({
                employee_id: String(existing.employee_id || ""),
                uan_number: existing.uan_number || "",
                employee_name: existing.employee_name || "",
                employee_code: existing.employee_code || "",
                date_of_birth: existing.date_of_birth || "",
                aadhaar_number: existing.aadhaar_number || "",
                gender: existing.gender || "",
                father_or_husband_name: existing.father_or_husband_name || "",
                mobile: existing.mobile || "",
                date_of_joining: existing.date_of_joining || "",
                pf_applicable: Boolean(existing.pf_applicable),
            });
        } else if (!isEdit) {
            setForm(emptyPF);
        }
    }, [open, isEdit, existing]);

    const handleEmployeeChange = (empIdStr) => {
        const emp = employees.find((e) => String(e.id) === String(empIdStr));
        if (!emp) {
            setForm((prev) => ({ ...prev, employee_id: "" }));
            return;
        }
        if (!isEdit && emp.has_pf) {
            toast.error(`PF details already exist for ${emp.name} (${emp.employee_code}). Please edit it from PF Details Summary.`);
            return;
        }
        setForm((prev) => ({
            ...prev,
            employee_id: String(emp.id),
            employee_name: emp.name || "",
            employee_code: emp.employee_code || "",
            date_of_birth: emp.date_of_birth || "",
            aadhaar_number: emp.aadhaar_number || "",
            gender: emp.gender || "",
            father_or_husband_name: emp.father_name || prev.father_or_husband_name || "",
            mobile: emp.mobile || "",
            date_of_joining: emp.date_of_joining || "",
        }));
    };

    const mutation = useMutation({
        mutationFn: async () => {
            if (!form.employee_id) throw new Error("Please select an employee.");
            if (!form.uan_number.trim()) throw new Error("UAN Number is required.");
            const payload = {
                uan_number: form.uan_number.trim(),
                employee_name: form.employee_name.trim(),
                employee_code: form.employee_code.trim() || null,
                date_of_birth: form.date_of_birth || null,
                aadhaar_number: form.aadhaar_number || null,
                gender: form.gender || null,
                father_or_husband_name: form.father_or_husband_name.trim() || null,
                mobile: form.mobile.trim() || null,
                date_of_joining: form.date_of_joining || null,
                pf_applicable: Boolean(form.pf_applicable),
            };
            if (isEdit) {
                return updatePFDetail(editId, payload);
            }
            return createPFDetail({ ...payload, employee_id: Number(form.employee_id) });
        },
        onSuccess: (res) => {
            toast.success(isEdit ? "PF Details updated successfully." : "PF Details saved successfully.");
            qc.invalidateQueries({ queryKey: ["hr-pf-details"] });
            qc.invalidateQueries({ queryKey: ["hr-pf-esi-employees"] });
            qc.invalidateQueries({ queryKey: ["hr-dashboard"] });
            qc.invalidateQueries({ queryKey: ["hr-salary-preview"] });
            if (onSaved) onSaved(res);
            onOpenChange(false);
        },
        onError: (err) => toast.error(err.message || "Failed to save PF Details."),
    });

    const selectedEmp = employees.find((e) => String(e.id) === String(form.employee_id));
    const loading = loadingEmps || (isEdit && loadingExisting);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-100 text-indigo-700">
                            <ShieldCheck className="h-4 w-4" />
                        </span>
                        {isEdit ? "Edit PF Details" : "Add PF Details"}
                    </DialogTitle>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-12 text-muted-foreground gap-2 text-sm">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading employee details...
                    </div>
                ) : (
                    <form
                        autoComplete="off"
                        onSubmit={(e) => {
                            e.preventDefault();
                            mutation.mutate();
                        }}
                        className="space-y-4 py-1"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* 1. UAN Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">
                                    UAN Number <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    name="pf_uan_number_field"
                                    autoComplete="off"
                                    inputMode="numeric"
                                    value={form.uan_number}
                                    onChange={(e) => setForm({ ...form, uan_number: e.target.value })}
                                    placeholder="Enter 12-digit UAN Number"
                                    required
                                />
                            </div>

                            {/* 2. Employee Name (Emp Code shown as small text beneath) */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">
                                    Employee Name <span className="text-red-500">*</span>
                                </Label>
                                <select
                                    value={form.employee_id}
                                    onChange={(e) => handleEmployeeChange(e.target.value)}
                                    disabled={isEdit}
                                    required
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                                >
                                    <option value="">-- Select Employee --</option>
                                    {employees.map((emp) => (
                                        <option key={emp.id} value={emp.id} disabled={!isEdit && emp.has_pf}>
                                            {emp.name} ({emp.employee_code}){!isEdit && emp.has_pf ? " — PF Added" : ""}
                                        </option>
                                    ))}
                                </select>
                                {(form.employee_code || selectedEmp?.employee_code) && (
                                    <p className="text-[11px] font-medium text-muted-foreground pl-0.5">
                                        Emp Code: <span className="text-foreground font-semibold">{form.employee_code || selectedEmp?.employee_code}</span>
                                    </p>
                                )}
                            </div>

                            {/* 3. DOB */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Date of Birth (DOB)</Label>
                                <Input
                                    type="date"
                                    value={form.date_of_birth}
                                    onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                                />
                            </div>

                            {/* 4. Aadhaar Card Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Aadhaar Card Number</Label>
                                <div className="relative">
                                    <Input
                                        type="text"
                                        name="aadhaar_card_number_field"
                                        autoComplete="off"
                                        inputMode="numeric"
                                        data-lpignore="true"
                                        data-1p-ignore="true"
                                        style={!showAadhaar ? { WebkitTextSecurity: "disc" } : undefined}
                                        value={form.aadhaar_number}
                                        onChange={(e) => {
                                            const raw = e.target.value;
                                            setForm({
                                                ...form,
                                                aadhaar_number: raw.toUpperCase().includes("X") ? raw : sanitizeAadhaarInput(raw),
                                            });
                                        }}
                                        placeholder="12-digit Aadhaar Number"
                                        maxLength={14}
                                        className="pr-9"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowAadhaar((s) => !s)}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        title={showAadhaar ? "Hide Aadhaar" : "Show Aadhaar"}
                                    >
                                        {showAadhaar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>

                            {/* 5. Gender */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Gender</Label>
                                <select
                                    value={form.gender}
                                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <option value="">-- Select Gender --</option>
                                    {GENDERS.map((g) => (
                                        <option key={g} value={g}>{g}</option>
                                    ))}
                                </select>
                            </div>

                            {/* 6. Father's / Husband's Name */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Father&apos;s / Husband&apos;s Name</Label>
                                <Input
                                    value={form.father_or_husband_name}
                                    onChange={(e) => setForm({ ...form, father_or_husband_name: e.target.value })}
                                    placeholder="Enter Father's or Husband's Name"
                                />
                            </div>

                            {/* 7. Mobile Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Mobile Number</Label>
                                <Input
                                    value={form.mobile}
                                    onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, "").slice(0, 15) })}
                                    placeholder="10-digit Mobile Number"
                                />
                            </div>

                            {/* 8. Date of Joining */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Date of Joining</Label>
                                <Input
                                    type="date"
                                    value={form.date_of_joining}
                                    onChange={(e) => setForm({ ...form, date_of_joining: e.target.value })}
                                />
                            </div>

                            {/* 9. PF Applicable (Yes/No) */}
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label className="text-xs font-semibold">PF Applicable (Yes / No)</Label>
                                <div className="flex items-center gap-3 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setForm({ ...form, pf_applicable: true })}
                                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-all ${
                                            form.pf_applicable
                                                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                                                : "bg-background text-muted-foreground border-input hover:bg-muted"
                                        }`}
                                    >
                                        Yes — PF Applicable
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setForm({ ...form, pf_applicable: false })}
                                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-all ${
                                            !form.pf_applicable
                                                ? "bg-slate-700 text-white border-slate-700 shadow-sm"
                                                : "bg-background text-muted-foreground border-input hover:bg-muted"
                                        }`}
                                    >
                                        No — Deduction ₹0
                                    </button>
                                </div>
                                <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-1">
                                    <AlertCircle className="h-3 w-3 shrink-0" />
                                    PF deduction applies independently in future salary calculations only when set to Yes. Existing historical salary slips remain unchanged.
                                </p>
                            </div>
                        </div>

                        <DialogFooter className="pt-3 border-t">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={mutation.isPending} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                                {mutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                                {isEdit ? "Update PF Details" : "Save PF Details"}
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}

export function ESIDetailModal({ open, onOpenChange, editId = null, onSaved }) {
    const qc = useQueryClient();
    const isEdit = Boolean(editId);
    const [form, setForm] = useState(emptyESI);
    const [showAadhaar, setShowAadhaar] = useState(false);

    const { data: employees = [], isLoading: loadingEmps } = useQuery({
        queryKey: ["hr-pf-esi-employees"],
        queryFn: fetchPFESIEmployees,
        enabled: open,
    });

    const { data: existing, isLoading: loadingExisting } = useQuery({
        queryKey: ["hr-esi-detail", editId],
        queryFn: () => fetchESIDetail(editId),
        enabled: open && isEdit,
    });

    useEffect(() => {
        if (!open) {
            setShowAadhaar(false);
            return;
        }
        if (isEdit && existing) {
            setForm({
                employee_id: String(existing.employee_id || ""),
                ip_number: existing.ip_number || "",
                uan_number: existing.uan_number || "",
                employee_name: existing.employee_name || "",
                employee_code: existing.employee_code || "",
                date_of_birth: existing.date_of_birth || "",
                aadhaar_number: existing.aadhaar_number || "",
                gender: existing.gender || "",
                father_or_husband_name: existing.father_or_husband_name || "",
                mobile: existing.mobile || "",
                date_of_joining: existing.date_of_joining || "",
                esi_applicable: Boolean(existing.esi_applicable),
                family_nominee_details: existing.family_nominee_details || "",
            });
        } else if (!isEdit) {
            setForm(emptyESI);
        }
    }, [open, isEdit, existing]);

    const handleEmployeeChange = (empIdStr) => {
        const emp = employees.find((e) => String(e.id) === String(empIdStr));
        if (!emp) {
            setForm((prev) => ({ ...prev, employee_id: "" }));
            return;
        }
        if (!isEdit && emp.has_esi) {
            toast.error(`ESI details already exist for ${emp.name} (${emp.employee_code}). Please edit it from ESI Details Summary.`);
            return;
        }
        setForm((prev) => ({
            ...prev,
            employee_id: String(emp.id),
            employee_name: emp.name || "",
            employee_code: emp.employee_code || "",
            date_of_birth: emp.date_of_birth || "",
            aadhaar_number: emp.aadhaar_number || "",
            gender: emp.gender || "",
            father_or_husband_name: emp.father_name || prev.father_or_husband_name || "",
            mobile: emp.mobile || "",
            date_of_joining: emp.date_of_joining || "",
        }));
    };

    const mutation = useMutation({
        mutationFn: async () => {
            if (!form.employee_id) throw new Error("Please select an employee.");
            if (!form.ip_number.trim()) throw new Error("IP Number is required.");
            const payload = {
                ip_number: form.ip_number.trim(),
                uan_number: form.uan_number.trim() || null,
                employee_name: form.employee_name.trim(),
                employee_code: form.employee_code.trim() || null,
                date_of_birth: form.date_of_birth || null,
                aadhaar_number: form.aadhaar_number || null,
                gender: form.gender || null,
                father_or_husband_name: form.father_or_husband_name.trim() || null,
                mobile: form.mobile.trim() || null,
                date_of_joining: form.date_of_joining || null,
                esi_applicable: Boolean(form.esi_applicable),
                family_nominee_details: form.family_nominee_details.trim() || null,
            };
            if (isEdit) {
                return updateESIDetail(editId, payload);
            }
            return createESIDetail({ ...payload, employee_id: Number(form.employee_id) });
        },
        onSuccess: (res) => {
            toast.success(isEdit ? "ESI Details updated successfully." : "ESI Details saved successfully.");
            qc.invalidateQueries({ queryKey: ["hr-esi-details"] });
            qc.invalidateQueries({ queryKey: ["hr-pf-esi-employees"] });
            qc.invalidateQueries({ queryKey: ["hr-dashboard"] });
            qc.invalidateQueries({ queryKey: ["hr-salary-preview"] });
            if (onSaved) onSaved(res);
            onOpenChange(false);
        },
        onError: (err) => toast.error(err.message || "Failed to save ESI Details."),
    });

    const selectedEmp = employees.find((e) => String(e.id) === String(form.employee_id));
    const loading = loadingEmps || (isEdit && loadingExisting);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-100 text-rose-700">
                            <HeartPulse className="h-4 w-4" />
                        </span>
                        {isEdit ? "Edit ESI Details" : "Add ESI Details"}
                    </DialogTitle>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-12 text-muted-foreground gap-2 text-sm">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading employee details...
                    </div>
                ) : (
                    <form
                        autoComplete="off"
                        onSubmit={(e) => {
                            e.preventDefault();
                            mutation.mutate();
                        }}
                        className="space-y-4 py-1"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* 1. IP Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">
                                    IP Number <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    name="esi_ip_number_field"
                                    autoComplete="off"
                                    value={form.ip_number}
                                    onChange={(e) => setForm({ ...form, ip_number: e.target.value })}
                                    placeholder="Enter ESI IP Number"
                                    required
                                />
                            </div>

                            {/* 2. UAN Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">UAN Number</Label>
                                <Input
                                    name="esi_uan_number_field"
                                    autoComplete="off"
                                    inputMode="numeric"
                                    value={form.uan_number}
                                    onChange={(e) => setForm({ ...form, uan_number: e.target.value })}
                                    placeholder="Enter UAN Number (Optional)"
                                />
                            </div>

                            {/* 3. Employee Name (Emp Code shown beneath) */}
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label className="text-xs font-semibold">
                                    Employee Name <span className="text-red-500">*</span>
                                </Label>
                                <select
                                    value={form.employee_id}
                                    onChange={(e) => handleEmployeeChange(e.target.value)}
                                    disabled={isEdit}
                                    required
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                                >
                                    <option value="">-- Select Employee --</option>
                                    {employees.map((emp) => (
                                        <option key={emp.id} value={emp.id} disabled={!isEdit && emp.has_esi}>
                                            {emp.name} ({emp.employee_code}){!isEdit && emp.has_esi ? " — ESI Added" : ""}
                                        </option>
                                    ))}
                                </select>
                                {(form.employee_code || selectedEmp?.employee_code) && (
                                    <p className="text-[11px] font-medium text-muted-foreground pl-0.5">
                                        Emp Code: <span className="text-foreground font-semibold">{form.employee_code || selectedEmp?.employee_code}</span>
                                    </p>
                                )}
                            </div>

                            {/* 4. DOB */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Date of Birth (DOB)</Label>
                                <Input
                                    type="date"
                                    value={form.date_of_birth}
                                    onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                                />
                            </div>

                            {/* 5. Aadhaar Card Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Aadhaar Card Number</Label>
                                <div className="relative">
                                    <Input
                                        type="text"
                                        name="aadhaar_card_number_field"
                                        autoComplete="off"
                                        inputMode="numeric"
                                        data-lpignore="true"
                                        data-1p-ignore="true"
                                        style={!showAadhaar ? { WebkitTextSecurity: "disc" } : undefined}
                                        value={form.aadhaar_number}
                                        onChange={(e) => {
                                            const raw = e.target.value;
                                            setForm({
                                                ...form,
                                                aadhaar_number: raw.toUpperCase().includes("X") ? raw : sanitizeAadhaarInput(raw),
                                            });
                                        }}
                                        placeholder="12-digit Aadhaar Number"
                                        maxLength={14}
                                        className="pr-9"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowAadhaar((s) => !s)}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        title={showAadhaar ? "Hide Aadhaar" : "Show Aadhaar"}
                                    >
                                        {showAadhaar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>

                            {/* 6. Gender */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Gender</Label>
                                <select
                                    value={form.gender}
                                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <option value="">-- Select Gender --</option>
                                    {GENDERS.map((g) => (
                                        <option key={g} value={g}>{g}</option>
                                    ))}
                                </select>
                            </div>

                            {/* 7. Father's / Husband's Name */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Father&apos;s / Husband&apos;s Name</Label>
                                <Input
                                    value={form.father_or_husband_name}
                                    onChange={(e) => setForm({ ...form, father_or_husband_name: e.target.value })}
                                    placeholder="Enter Father's or Husband's Name"
                                />
                            </div>

                            {/* 8. Mobile Number */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Mobile Number</Label>
                                <Input
                                    value={form.mobile}
                                    onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, "").slice(0, 15) })}
                                    placeholder="10-digit Mobile Number"
                                />
                            </div>

                            {/* 9. Date of Joining */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Date of Joining</Label>
                                <Input
                                    type="date"
                                    value={form.date_of_joining}
                                    onChange={(e) => setForm({ ...form, date_of_joining: e.target.value })}
                                />
                            </div>

                            {/* 10. ESI Applicable (Yes/No) */}
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label className="text-xs font-semibold">ESI Applicable (Yes / No)</Label>
                                <div className="flex items-center gap-3 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setForm({ ...form, esi_applicable: true })}
                                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-all ${
                                            form.esi_applicable
                                                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                                                : "bg-background text-muted-foreground border-input hover:bg-muted"
                                        }`}
                                    >
                                        Yes — ESI Applicable
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setForm({ ...form, esi_applicable: false })}
                                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-all ${
                                            !form.esi_applicable
                                                ? "bg-slate-700 text-white border-slate-700 shadow-sm"
                                                : "bg-background text-muted-foreground border-input hover:bg-muted"
                                        }`}
                                    >
                                        No — Deduction ₹0
                                    </button>
                                </div>
                                <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-1">
                                    <AlertCircle className="h-3 w-3 shrink-0" />
                                    ESI deduction applies independently in future salary calculations only when set to Yes. Existing historical salary slips remain unchanged.
                                </p>
                            </div>

                            {/* 11. Family / Nominee Details */}
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label className="text-xs font-semibold">Family / Nominee Details</Label>
                                <Textarea
                                    value={form.family_nominee_details}
                                    onChange={(e) => setForm({ ...form, family_nominee_details: e.target.value })}
                                    placeholder="Enter family member / nominee name, relation, DOB, etc."
                                    rows={3}
                                />
                            </div>
                        </div>

                        <DialogFooter className="pt-3 border-t">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={mutation.isPending} className="bg-rose-600 hover:bg-rose-700 text-white">
                                {mutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                                {isEdit ? "Update ESI Details" : "Save ESI Details"}
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
