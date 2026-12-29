import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    CalendarClock,
    CheckCircle2,
    FileSignature,
    History,
    Plus,
    ShieldCheck,
    Trash2,
    Upload,
    XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    createStoreReportSignatory,
    deleteDailyWiseSignature,
    deleteStoreReportSignatory,
    fetchDailyWiseReportConfig,
    fetchStoreReportSignatories,
    fetchStoreReportVerificationConfig,
    fetchStoreReportVerificationHistory,
    fetchUsers,
    updateDailyWiseReportConfig,
    updateStoreReportSignatory,
    updateStoreReportVerificationConfig,
    uploadDailyWiseSignature,
    uploadStoreReportSignatoryImage,
} from "@/lib/api";
import { toast } from "sonner";

const apiBase = () => import.meta.env.VITE_API_URL || "";

function fmtDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export default function StoreReportSignatureSettingsDialog({ open, onOpenChange, monthKey }) {
    const queryClient = useQueryClient();
    const [tab, setTab] = useState("signatures");

    // Add signatory form state
    const [selectedUserId, setSelectedUserId] = useState("");
    const [employeeName, setEmployeeName] = useState("");
    const [designation, setDesignation] = useState("");
    const [sequence, setSequence] = useState("1");
    const [isActive, setIsActive] = useState(true);
    const [pendingFile, setPendingFile] = useState(null);
    const [draftDailySigs, setDraftDailySigs] = useState([]);
    const [draftDailySigMode, setDraftDailySigMode] = useState("signature");
    const [customDailySig, setCustomDailySig] = useState("");

    // Date config state
    const [startDay, setStartDay] = useState("1");
    const [endDay, setEndDay] = useState("6");
    const [rowDates, setRowDates] = useState({});

    const { data: users = [] } = useQuery({
        queryKey: ["users"],
        queryFn: fetchUsers,
        enabled: open,
    });

    const { data: signatories = [], isLoading: sigLoading } = useQuery({
        queryKey: ["store-report-signatories"],
        queryFn: fetchStoreReportSignatories,
        enabled: open,
    });

    const { data: dateConfig } = useQuery({
        queryKey: ["store-report-verification-config"],
        queryFn: fetchStoreReportVerificationConfig,
        enabled: open,
    });

    const { data: history = [] } = useQuery({
        queryKey: ["store-report-verification-history"],
        queryFn: () => fetchStoreReportVerificationHistory(),
        enabled: open && tab === "history",
    });

    const { data: dailyConfig } = useQuery({
        queryKey: ["store-daily-wise-config"],
        queryFn: fetchDailyWiseReportConfig,
        enabled: open && tab === "daily-signatures",
    });

    useEffect(() => {
        if (!open || tab !== "daily-signatures") return;
        const saved = dailyConfig?.daily_signatures;
        setDraftDailySigs(
            Array.isArray(saved)
                ? [...saved]
                : ["Stores Officer", "QC Engineer", "Factory Manager"]
        );
        setDraftDailySigMode(dailyConfig?.daily_signature_mode === "name_only" ? "name_only" : "signature");
        setCustomDailySig("");
    }, [open, tab, dailyConfig]);

    const saveDailySigsMut = useMutation({
        mutationFn: updateDailyWiseReportConfig,
        onSuccess: () => {
            toast.success("Daily Wise Report signatures saved.");
            queryClient.invalidateQueries({ queryKey: ["store-daily-wise-config"] });
            queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report", "daily"] });
        },
        onError: (err) => toast.error(err?.message || "Failed to save Daily Wise signatures."),
    });

    const uploadDailySigMut = useMutation({
        mutationFn: ({ designation: desig, file }) => uploadDailyWiseSignature(desig, file),
        onSuccess: () => {
            toast.success("Daily Wise signature image uploaded.");
            queryClient.invalidateQueries({ queryKey: ["store-daily-wise-config"] });
            queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report", "daily"] });
        },
        onError: (err) => toast.error(err?.message || "Failed to upload signature image."),
    });

    const deleteDailySigMut = useMutation({
        mutationFn: (desig) => deleteDailyWiseSignature(desig),
        onSuccess: () => {
            toast.success("Custom daily signature image removed.");
            queryClient.invalidateQueries({ queryKey: ["store-daily-wise-config"] });
            queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report", "daily"] });
        },
        onError: (err) => toast.error(err?.message || "Failed to remove signature image."),
    });

    useEffect(() => {
        if (dateConfig) {
            setStartDay(String(dateConfig.start_day ?? 1));
            setEndDay(String(dateConfig.end_day ?? 6));
        }
    }, [dateConfig]);

    useEffect(() => {
        if (signatories && signatories.length > 0) {
            const maxSeq = Math.max(...signatories.map((s) => Number(s.sequence || 0)));
            setSequence(String(maxSeq + 1));
            const nextMap = {};
            signatories.forEach((s) => {
                nextMap[s.id] = {
                    start: s.verify_start_day != null ? String(s.verify_start_day) : "",
                    end: s.verify_end_day != null ? String(s.verify_end_day) : "",
                };
            });
            setRowDates(nextMap);
        } else {
            setSequence("1");
            setRowDates({});
        }
    }, [signatories]);

    const invalidateAll = () => {
        queryClient.invalidateQueries({ queryKey: ["store-report-signatories"] });
        queryClient.invalidateQueries({ queryKey: ["store-report-verification-config"] });
        queryClient.invalidateQueries({ queryKey: ["store-report-verification-status"] });
        queryClient.invalidateQueries({ queryKey: ["store-report-verification-history"] });
        queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report"] });
    };

    const createMut = useMutation({
        mutationFn: async () => {
            if (!selectedUserId) throw new Error("Please select a User ID.");
            if (!designation.trim()) throw new Error("Please enter a Designation.");
            const created = await createStoreReportSignatory({
                user_id: Number(selectedUserId),
                employee_name: employeeName.trim() || undefined,
                designation: designation.trim(),
                sequence: Math.max(1, Number(sequence) || 1),
                is_active: isActive,
            });
            if (pendingFile && created?.id) {
                await uploadStoreReportSignatoryImage(created.id, pendingFile);
            }
            return created;
        },
        onSuccess: () => {
            toast.success("Signatory added.");
            setSelectedUserId("");
            setEmployeeName("");
            setDesignation("");
            setPendingFile(null);
            invalidateAll();
        },
        onError: (err) => toast.error(err?.message || "Failed to add signatory."),
    });

    const updateMut = useMutation({
        mutationFn: ({ id, body }) => updateStoreReportSignatory(id, body),
        onSuccess: () => {
            toast.success("Signatory updated.");
            invalidateAll();
        },
        onError: (err) => toast.error(err?.message || "Failed to update signatory."),
    });

    const uploadMut = useMutation({
        mutationFn: ({ id, file }) => uploadStoreReportSignatoryImage(id, file),
        onSuccess: () => {
            toast.success("Signature image uploaded.");
            invalidateAll();
        },
        onError: (err) => toast.error(err?.message || "Signature upload failed."),
    });

    const deleteMut = useMutation({
        mutationFn: (id) => deleteStoreReportSignatory(id),
        onSuccess: () => {
            toast.success("Signatory removed (historical verifications preserved).");
            invalidateAll();
        },
        onError: (err) => toast.error(err?.message || "Failed to remove signatory."),
    });

    const saveDateConfigMut = useMutation({
        mutationFn: () => {
            const s = Number(startDay);
            const e = Number(endDay);
            if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || s > 31 || e < 1 || e > 31) {
                throw new Error("Dates must be whole numbers between 1 and 31.");
            }
            if (s > e) {
                throw new Error("Verification Start Date cannot be after End Date.");
            }
            return updateStoreReportVerificationConfig({ start_day: s, end_day: e });
        },
        onSuccess: () => {
            toast.success("Monthly verification window updated.");
            invalidateAll();
        },
        onError: (err) => toast.error(err?.message || "Failed to update verification dates."),
    });

    const configuredUserIds = new Set(signatories.map((s) => Number(s.user_id)));

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <ShieldCheck className="h-5 w-5 text-[#8B0000]" />
                        Super Admin — Group Wise Stock Report Signature &amp; Verification Settings
                    </DialogTitle>
                    <DialogDescription>
                        Configure authorized signatories, upload signatures, and control the monthly verification date window (current report month: {monthKey}).
                    </DialogDescription>
                </DialogHeader>

                {/* Sub-tabs */}
                <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                        type="button"
                        onClick={() => setTab("signatures")}
                        className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            tab === "signatures" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <FileSignature className="h-3.5 w-3.5" />
                        Signature Configuration ({signatories.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("dates")}
                        className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            tab === "dates" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <CalendarClock className="h-3.5 w-3.5" />
                        Monthly Verification Date Control
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("history")}
                        className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            tab === "history" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <History className="h-3.5 w-3.5" />
                        Verification History
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("daily-signatures")}
                        className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            tab === "daily-signatures" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <FileSignature className="h-3.5 w-3.5" />
                        Day Wise Report Signatures
                    </button>
                </div>

                {tab === "signatures" && (
                    <div className="space-y-5">
                        {/* Add New Signatory */}
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                Add Configured Signatory
                            </h3>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-3">
                                    User ID *
                                    <select
                                        value={selectedUserId}
                                        onChange={(e) => {
                                            const uid = e.target.value;
                                            setSelectedUserId(uid);
                                            const found = users.find((u) => String(u.id) === String(uid));
                                            setEmployeeName(found?.name || "");
                                        }}
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                                    >
                                        <option value="">Select User...</option>
                                        {users.map((u) => (
                                            <option
                                                key={u.id}
                                                value={u.id}
                                                disabled={configuredUserIds.has(Number(u.id))}
                                            >
                                                #{u.id} — {u.name} {configuredUserIds.has(Number(u.id)) ? "(Added)" : ""}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-3">
                                    Employee Name
                                    <input
                                        type="text"
                                        value={employeeName}
                                        onChange={(e) => setEmployeeName(e.target.value)}
                                        placeholder="Auto-filled from User"
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                                    />
                                </label>

                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-3">
                                    Designation *
                                    <input
                                        type="text"
                                        value={designation}
                                        onChange={(e) => setDesignation(e.target.value)}
                                        placeholder="e.g. Store Manager"
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                                    />
                                </label>

                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-1">
                                    Seq.
                                    <input
                                        type="number"
                                        min="1"
                                        value={sequence}
                                        onChange={(e) => setSequence(e.target.value)}
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                                    />
                                </label>

                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                                    Status
                                    <select
                                        value={isActive ? "active" : "inactive"}
                                        onChange={(e) => setIsActive(e.target.value === "active")}
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                                    >
                                        <option value="active">Active</option>
                                        <option value="inactive">Inactive</option>
                                    </select>
                                </label>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-100">
                                        <Upload className="h-3.5 w-3.5" />
                                        {pendingFile ? pendingFile.name : "Select Signature Image (PNG/JPG)"}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/jpg"
                                        className="hidden"
                                        onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
                                    />
                                </label>

                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={createMut.isPending}
                                    onClick={() => createMut.mutate()}
                                    className="gap-1.5"
                                >
                                    <Plus className="h-4 w-4" />
                                    {createMut.isPending ? "Saving..." : "Add Signatory"}
                                </Button>
                            </div>
                        </div>

                        {/* Existing Signatories Table */}
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-xs sm:text-sm">
                                <thead className="bg-slate-900 text-xs font-semibold uppercase text-white">
                                    <tr>
                                        <th className="px-3 py-2.5 text-center w-16">Seq</th>
                                        <th className="px-3 py-2.5 text-left">User ID &amp; Name</th>
                                        <th className="px-3 py-2.5 text-left">Designation</th>
                                        <th className="px-3 py-2.5 text-center">Signature</th>
                                        <th className="px-3 py-2.5 text-center">Status</th>
                                        <th className="px-3 py-2.5 text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {sigLoading ? (
                                        <tr>
                                            <td colSpan={6} className="p-6 text-center text-slate-500">
                                                Loading signatories...
                                            </td>
                                        </tr>
                                    ) : signatories.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="p-6 text-center text-slate-500">
                                                No signatories configured yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        signatories.map((sig) => (
                                            <tr key={sig.id} className="hover:bg-slate-50">
                                                <td className="px-3 py-2.5 text-center">
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        defaultValue={sig.sequence}
                                                        onBlur={(e) => {
                                                            const nextSeq = Math.max(1, Number(e.target.value) || 1);
                                                            if (nextSeq !== sig.sequence) {
                                                                updateMut.mutate({ id: sig.id, body: { sequence: nextSeq } });
                                                            }
                                                        }}
                                                        className="h-7 w-14 rounded border border-slate-300 text-center text-xs"
                                                    />
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <select
                                                        value={sig.user_id ?? ""}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            if (!val) {
                                                                updateMut.mutate({ id: sig.id, body: { clear_user: true } });
                                                            } else {
                                                                updateMut.mutate({ id: sig.id, body: { user_id: Number(val) } });
                                                            }
                                                        }}
                                                        className="h-8 w-full min-w-[180px] rounded border border-slate-300 bg-white px-2 text-xs text-slate-900"
                                                    >
                                                        <option value="">-- Select User ID --</option>
                                                        {users.map((u) => (
                                                            <option
                                                                key={u.id}
                                                                value={u.id}
                                                                disabled={
                                                                    configuredUserIds.has(Number(u.id)) &&
                                                                    Number(sig.user_id) !== Number(u.id)
                                                                }
                                                            >
                                                                #{u.id} — {u.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    {sig.user_id ? (
                                                        <div className="mt-0.5 text-[11px] text-slate-500">
                                                            Assigned: {sig.employee_name} (#{sig.user_id})
                                                        </div>
                                                    ) : (
                                                        <div className="mt-0.5 text-[11px] text-amber-600">
                                                            User not assigned yet
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <input
                                                        type="text"
                                                        defaultValue={sig.designation}
                                                        onBlur={(e) => {
                                                            const val = e.target.value.trim();
                                                            if (val && val !== sig.designation) {
                                                                updateMut.mutate({ id: sig.id, body: { designation: val } });
                                                            }
                                                        }}
                                                        className="h-7 w-full min-w-[140px] rounded border border-slate-300 px-2 text-xs"
                                                    />
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <div className="flex flex-col items-center gap-1">
                                                        {sig.signature_data_uri || sig.signature_url ? (
                                                            <img
                                                                src={sig.signature_data_uri || `${apiBase()}${sig.signature_url}`}
                                                                alt={sig.designation}
                                                                className="h-9 max-w-[120px] object-contain border border-slate-200 rounded bg-white px-1"
                                                            />
                                                        ) : (
                                                            <span className="text-[11px] text-amber-600">No image</span>
                                                        )}
                                                        <label className="cursor-pointer text-[11px] font-medium text-cyan-700 hover:underline">
                                                            {sig.signature_url ? "Change Image" : "Upload Image"}
                                                            <input
                                                                type="file"
                                                                accept="image/png,image/jpeg,image/jpg"
                                                                className="hidden"
                                                                onChange={(e) => {
                                                                    const f = e.target.files?.[0];
                                                                    if (f) uploadMut.mutate({ id: sig.id, file: f });
                                                                }}
                                                            />
                                                        </label>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateMut.mutate({
                                                                id: sig.id,
                                                                body: { is_active: !sig.is_active },
                                                            })
                                                        }
                                                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                                            sig.is_active
                                                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                                                : "border-slate-200 bg-slate-100 text-slate-500"
                                                        }`}
                                                    >
                                                        {sig.is_active ? (
                                                            <>
                                                                <CheckCircle2 className="h-3 w-3" /> Active
                                                            </>
                                                        ) : (
                                                            <>
                                                                <XCircle className="h-3 w-3" /> Inactive
                                                            </>
                                                        )}
                                                    </button>
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => deleteMut.mutate(sig.id)}
                                                        className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                        title="Remove signatory"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {tab === "dates" && (
                    <div className="space-y-5">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">Global Default Verification Date Window</h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Applies to all signatories that use Default dates (default: 1st to 6th). Changing dates never alters previous verification records.
                                </p>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-3 items-end">
                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                                    Default Start Date (Day 1–31)
                                    <input
                                        type="number"
                                        min="1"
                                        max="31"
                                        value={startDay}
                                        onChange={(e) => setStartDay(e.target.value)}
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                                    Default End Date (Day 1–31)
                                    <input
                                        type="number"
                                        min="1"
                                        max="31"
                                        value={endDay}
                                        onChange={(e) => setEndDay(e.target.value)}
                                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                                    />
                                </label>
                                <Button
                                    type="button"
                                    disabled={saveDateConfigMut.isPending}
                                    onClick={() => saveDateConfigMut.mutate()}
                                    className="h-9"
                                >
                                    {saveDateConfigMut.isPending ? "Saving..." : "Save Default Dates"}
                                </Button>
                            </div>
                        </div>

                        {/* Per-Signatory (Per User ID) Verification Window */}
                        <div className="space-y-2">
                            <div>
                                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                    Per-User ID Verification Date Control
                                </h4>
                                <p className="text-[11px] text-slate-500">
                                    Set a custom verification date window for each signatory User ID, or leave blank to use the Global Default ({startDay}–{endDay}).
                                </p>
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-900 text-white uppercase">
                                        <tr>
                                            <th className="px-3 py-2 text-left">Role &amp; User ID</th>
                                            <th className="px-3 py-2 text-center">Start Day</th>
                                            <th className="px-3 py-2 text-center">End Day</th>
                                            <th className="px-3 py-2 text-center">Effective Window</th>
                                            <th className="px-3 py-2 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {signatories.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="p-4 text-center text-slate-500">
                                                    No signatories configured.
                                                </td>
                                            </tr>
                                        ) : (
                                            signatories.map((sig) => {
                                                const cur = rowDates[sig.id] || { start: "", end: "" };
                                                const hasCustom = sig.verify_start_day != null && sig.verify_end_day != null;
                                                const effStart = hasCustom ? sig.verify_start_day : (dateConfig?.start_day ?? 1);
                                                const effEnd = hasCustom ? sig.verify_end_day : (dateConfig?.end_day ?? 6);
                                                return (
                                                    <tr key={sig.id} className="hover:bg-slate-50">
                                                        <td className="px-3 py-2">
                                                            <div className="font-semibold text-slate-900">{sig.designation}</div>
                                                            <div className="text-[11px] text-slate-500">
                                                                {sig.user_id ? `${sig.employee_name} (#${sig.user_id})` : "User not assigned"}
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 text-center">
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                max="31"
                                                                placeholder={String(dateConfig?.start_day ?? 1)}
                                                                value={cur.start}
                                                                onChange={(e) =>
                                                                    setRowDates((prev) => ({
                                                                        ...prev,
                                                                        [sig.id]: { ...cur, start: e.target.value },
                                                                    }))
                                                                }
                                                                className="h-8 w-16 rounded border border-slate-300 bg-white text-center text-xs"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2 text-center">
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                max="31"
                                                                placeholder={String(dateConfig?.end_day ?? 6)}
                                                                value={cur.end}
                                                                onChange={(e) =>
                                                                    setRowDates((prev) => ({
                                                                        ...prev,
                                                                        [sig.id]: { ...cur, end: e.target.value },
                                                                    }))
                                                                }
                                                                className="h-8 w-16 rounded border border-slate-300 bg-white text-center text-xs"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2 text-center">
                                                            <span
                                                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                                                    hasCustom
                                                                        ? "border-cyan-200 bg-cyan-50 text-cyan-800"
                                                                        : "border-slate-200 bg-slate-100 text-slate-600"
                                                                }`}
                                                            >
                                                                Day {effStart} – {effEnd} ({hasCustom ? "Custom" : "Default"})
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2 text-right space-x-1">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                disabled={updateMut.isPending}
                                                                onClick={() => {
                                                                    const sStr = (cur.start || "").trim();
                                                                    const eStr = (cur.end || "").trim();
                                                                    if (!sStr && !eStr) {
                                                                        updateMut.mutate({ id: sig.id, body: { clear_verify_dates: true } });
                                                                        return;
                                                                    }
                                                                    const s = Number(sStr || effStart);
                                                                    const e = Number(eStr || effEnd);
                                                                    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || s > 31 || e < 1 || e > 31) {
                                                                        toast.error("Days must be between 1 and 31.");
                                                                        return;
                                                                    }
                                                                    if (s > e) {
                                                                        toast.error("Start Day cannot be after End Day.");
                                                                        return;
                                                                    }
                                                                    updateMut.mutate({
                                                                        id: sig.id,
                                                                        body: { verify_start_day: s, verify_end_day: e },
                                                                    });
                                                                }}
                                                                className="h-7 px-2.5 text-xs"
                                                            >
                                                                Save
                                                            </Button>
                                                            {hasCustom ? (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={updateMut.isPending}
                                                                    onClick={() =>
                                                                        updateMut.mutate({
                                                                            id: sig.id,
                                                                            body: { clear_verify_dates: true },
                                                                        })
                                                                    }
                                                                    className="h-7 px-2 text-xs text-slate-500 hover:text-slate-900"
                                                                >
                                                                    Reset
                                                                </Button>
                                                            ) : null}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Audit Log */}
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                                Date Change Audit Log
                            </h4>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-900 text-white uppercase">
                                        <tr>
                                            <th className="px-3 py-2 text-left">Super Admin</th>
                                            <th className="px-3 py-2 text-left">Target</th>
                                            <th className="px-3 py-2 text-center">Old Window</th>
                                            <th className="px-3 py-2 text-center">New Window</th>
                                            <th className="px-3 py-2 text-right">Date &amp; Time</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {(dateConfig?.audit_logs || []).length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="p-5 text-center text-slate-500">
                                                    No date changes recorded yet (using default 1st to 6th).
                                                </td>
                                            </tr>
                                        ) : (
                                            dateConfig.audit_logs.map((log) => (
                                                <tr key={log.id} className="hover:bg-slate-50">
                                                    <td className="px-3 py-2 font-medium text-slate-900">
                                                        {log.admin_user_name} <span className="text-slate-400">(#{log.admin_user_id})</span>
                                                    </td>
                                                    <td className="px-3 py-2 text-slate-700 font-medium">
                                                        {log.target_label || "Global Default"}
                                                    </td>
                                                    <td className="px-3 py-2 text-center text-slate-600">
                                                        Day {log.old_start_day} – {log.old_end_day}
                                                    </td>
                                                    <td className="px-3 py-2 text-center font-semibold text-emerald-700">
                                                        Day {log.new_start_day} – {log.new_end_day}
                                                    </td>
                                                    <td className="px-3 py-2 text-right text-slate-600">
                                                        {fmtDateTime(log.changed_at)}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}

                {tab === "history" && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-xs sm:text-sm">
                            <thead className="bg-slate-900 text-xs text-white uppercase">
                                <tr>
                                    <th className="px-3 py-2.5 text-center">Month</th>
                                    <th className="px-3 py-2.5 text-left">User ID &amp; Name</th>
                                    <th className="px-3 py-2.5 text-left">Designation</th>
                                    <th className="px-3 py-2.5 text-right">Verified Date &amp; Time</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {history.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="p-6 text-center text-slate-500">
                                            No monthly verification records yet.
                                        </td>
                                    </tr>
                                ) : (
                                    history.map((h) => (
                                        <tr key={h.id} className="hover:bg-slate-50">
                                            <td className="px-3 py-2.5 text-center font-semibold text-slate-800">{h.month_key}</td>
                                            <td className="px-3 py-2.5 font-medium text-slate-900">
                                                {h.user_name} <span className="text-xs text-slate-400">(#{h.user_id})</span>
                                            </td>
                                            <td className="px-3 py-2.5 text-slate-600">{h.designation || "—"}</td>
                                            <td className="px-3 py-2.5 text-right text-slate-600">{fmtDateTime(h.verified_at)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {tab === "daily-signatures" && (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                        Day Wise Report — Select Signatures
                                    </h3>
                                    <p className="mt-1 text-xs text-slate-500">
                                        Select which designations/signatures should appear at the bottom of the Daily Wise Report (View, PDF &amp; Excel).
                                    </p>
                                </div>
                                <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-300 bg-white p-1 shadow-sm">
                                    <button
                                        type="button"
                                        onClick={() => setDraftDailySigMode("signature")}
                                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                            draftDailySigMode === "signature"
                                                ? "bg-slate-900 text-white shadow-sm"
                                                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                        }`}
                                    >
                                        Signature Image
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDraftDailySigMode("name_only")}
                                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                            draftDailySigMode === "name_only"
                                                ? "bg-amber-600 text-white shadow-sm"
                                                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                        }`}
                                    >
                                        Name Only
                                    </button>
                                </div>
                            </div>
                            {draftDailySigMode === "name_only" && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                    <strong>Name Only mode active:</strong> Daily Monitoring Report (View, PDF &amp; Excel) mein sirf designation/name show hoga — signature images safely saved rahengi, jab chahein wapas <strong>Signature Image</strong> par switch kar sakte hain.
                                </div>
                            )}

                            {(() => {
                                const presetDesigs = ["Stores Officer", "QC Engineer", "Factory Manager"];
                                const dbDesigs = signatories.map((s) => s.designation).filter(Boolean);
                                const dailyImgPreviews = dailyConfig?.daily_signature_previews || {};
                                const availByDesig = {};
                                (dailyConfig?.available_signatories || []).forEach((s) => {
                                    if (s.designation) availByDesig[s.designation.trim().toLowerCase()] = s;
                                });
                                signatories.forEach((s) => {
                                    if (s.designation && s.is_active && !availByDesig[s.designation.trim().toLowerCase()]) {
                                        availByDesig[s.designation.trim().toLowerCase()] = s;
                                    }
                                });
                                const allChoices = [];
                                const seen = new Set();
                                [...presetDesigs, ...dbDesigs, ...draftDailySigs].forEach((d) => {
                                    const clean = String(d || "").trim();
                                    if (clean && !seen.has(clean.toLowerCase())) {
                                        seen.add(clean.toLowerCase());
                                        allChoices.push(clean);
                                    }
                                });
                                const toggleSig = (desig) => {
                                    setDraftDailySigs((prev) => {
                                        const exists = prev.some((x) => x.toLowerCase() === desig.toLowerCase());
                                        if (exists) return prev.filter((x) => x.toLowerCase() !== desig.toLowerCase());
                                        return [...prev, desig];
                                    });
                                };
                                const addCustom = () => {
                                    const val = customDailySig.trim();
                                    if (!val) return;
                                    setDraftDailySigs((prev) =>
                                        prev.some((x) => x.toLowerCase() === val.toLowerCase()) ? prev : [...prev, val]
                                    );
                                    setCustomDailySig("");
                                };
                                return (
                                    <>
                                        <div className="grid gap-2.5 sm:grid-cols-2">
                                            {allChoices.map((desig) => {
                                                const key = desig.toLowerCase();
                                                const checked = draftDailySigs.some((x) => x.toLowerCase() === key);
                                                const customPreview = dailyImgPreviews[key];
                                                const fallbackSig = availByDesig[key];
                                                const imgSrc =
                                                    customPreview?.signature_data_uri ||
                                                    (customPreview?.signature_url ? `${apiBase()}${customPreview.signature_url}` : "") ||
                                                    fallbackSig?.signature_data_uri ||
                                                    (fallbackSig?.signature_url ? `${apiBase()}${fallbackSig.signature_url}` : "");
                                                const hasCustomUpload = Boolean(customPreview?.signature_url);
                                                return (
                                                    <div
                                                        key={desig}
                                                        className={`flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-xs transition ${
                                                            checked
                                                                ? "border-amber-300 bg-amber-50/80 text-slate-900"
                                                                : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                                                        }`}
                                                    >
                                                        <label className="flex items-center gap-2.5 cursor-pointer">
                                                            <Checkbox checked={checked} onCheckedChange={() => toggleSig(desig)} />
                                                            <span className={`flex-1 ${checked ? "font-semibold" : ""}`}>{desig}</span>
                                                        </label>
                                                        <div className="flex items-center justify-between gap-2 pl-6 pt-1 border-t border-slate-200/70">
                                                            {imgSrc ? (
                                                                <img
                                                                    src={imgSrc}
                                                                    alt={desig}
                                                                    className="h-8 max-w-[110px] object-contain rounded border border-slate-200 bg-white px-1"
                                                                />
                                                            ) : (
                                                                <span className="text-[11px] text-slate-400">No signature image</span>
                                                            )}
                                                            <div className="flex items-center gap-2">
                                                                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-cyan-700 hover:bg-slate-50">
                                                                    <Upload className="h-3 w-3" />
                                                                    {imgSrc ? "Change" : "Upload"}
                                                                    <input
                                                                        type="file"
                                                                        accept="image/png,image/jpeg,image/jpg"
                                                                        className="hidden"
                                                                        onChange={(e) => {
                                                                            const f = e.target.files?.[0];
                                                                            if (f) {
                                                                                uploadDailySigMut.mutate({ designation: desig, file: f });
                                                                            }
                                                                            e.target.value = "";
                                                                        }}
                                                                    />
                                                                </label>
                                                                {hasCustomUpload ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => deleteDailySigMut.mutate(desig)}
                                                                        className="inline-flex items-center rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                                                                        title="Remove uploaded signature"
                                                                    >
                                                                        <Trash2 className="h-3 w-3" />
                                                                    </button>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className="flex gap-2 pt-1">
                                            <input
                                                type="text"
                                                value={customDailySig}
                                                onChange={(e) => setCustomDailySig(e.target.value)}
                                                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }}
                                                placeholder="Add custom designation (e.g. Plant Head)..."
                                                className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-xs outline-none focus:border-cyan-500"
                                            />
                                            <Button type="button" variant="outline" size="sm" onClick={addCustom} className="h-9 text-xs">
                                                <Plus className="mr-1 h-3.5 w-3.5" />
                                                Add
                                            </Button>
                                        </div>

                                        <div className="flex items-center justify-between pt-2 border-t">
                                            <span className="text-xs text-slate-500">
                                                Selected: <strong>{draftDailySigs.length}</strong> signature{draftDailySigs.length === 1 ? "" : "s"}
                                            </span>
                                            <Button
                                                type="button"
                                                disabled={saveDailySigsMut.isPending}
                                                onClick={() =>
                                                    saveDailySigsMut.mutate({
                                                        daily_signatures: draftDailySigs,
                                                        daily_signature_mode: draftDailySigMode,
                                                    })
                                                }
                                            >
                                                {saveDailySigsMut.isPending ? "Saving..." : "Save Day Wise Signatures"}
                                            </Button>
                                        </div>
                                    </>
                                );
                            })()}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
