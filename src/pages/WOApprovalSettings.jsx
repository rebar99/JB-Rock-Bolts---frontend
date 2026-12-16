import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Trash2, Upload } from "lucide-react";
import {
    addWOPreparedBy,
    createWOApprovalLevel,
    deleteWOApprovalLevel,
    fetchWOApprovalSettings,
    fetchWOSignatureConfig,
    removeWOPreparedBy,
    resolveFileUrl,
    updateWOApprovalLevel,
    updateWOSlabApprovedBy,
    updateWOSlabCheckedBy,
    uploadWOPreparedBySignature,
    uploadWOSlabSignature,
} from "@/lib/api";

const empty = { name: "", min_amount: 0, max_amount: "", approver_ids: [], approval_rule: "any", is_enabled: true };
const inr = value => (value === null || value === undefined ? "No upper limit" : `₹${Number(value).toLocaleString("en-IN")}`);

export default function WOApprovalSettings() {
    const navigate = useNavigate();
    const qc = useQueryClient();

    const { data, isLoading } = useQuery({ queryKey: ["wo-approval-settings"], queryFn: fetchWOApprovalSettings });
    const { data: sigData } = useQuery({ queryKey: ["wo-signature-config"], queryFn: fetchWOSignatureConfig });

    const [form, setForm] = useState(empty);
    const [editingId, setEditingId] = useState(null);
    const [prepUserId, setPrepUserId] = useState("");

    const refresh = () => {
        qc.invalidateQueries({ queryKey: ["wo-approval-settings"] });
        qc.invalidateQueries({ queryKey: ["wo-signature-config"] });
    };

    const addLevel = useMutation({
        mutationFn: ({ id, body }) => (id ? updateWOApprovalLevel(id, body) : createWOApprovalLevel(body)),
        onSuccess: () => {
            setForm(empty);
            setEditingId(null);
            refresh();
            toast.success("Work Order approval level saved.");
        },
        onError: e => toast.error(e.message),
    });

    const removeLevel = useMutation({
        mutationFn: deleteWOApprovalLevel,
        onSuccess: () => {
            refresh();
            toast.success("Level deleted.");
        },
        onError: e => toast.error(e.message),
    });

    const addPrepared = useMutation({
        mutationFn: addWOPreparedBy,
        onSuccess: () => {
            setPrepUserId("");
            refresh();
            toast.success("Prepared By signatory added.");
        },
        onError: e => toast.error(e.message),
    });

    const delPrepared = useMutation({
        mutationFn: removeWOPreparedBy,
        onSuccess: refresh,
        onError: e => toast.error(e.message),
    });

    const setCheckedBy = useMutation({
        mutationFn: ({ levelId, user_id }) => updateWOSlabCheckedBy(levelId, { user_id }),
        onSuccess: () => {
            refresh();
            toast.success("Checked By updated.");
        },
        onError: e => toast.error(e.message),
    });

    const setApprovedBy = useMutation({
        mutationFn: ({ levelId, user_id }) => updateWOSlabApprovedBy(levelId, { user_id }),
        onSuccess: () => {
            refresh();
            toast.success("Approved By updated.");
        },
        onError: e => toast.error(e.message),
    });

    const handlePrepSigUpload = async (entryId, file) => {
        if (!file) return;
        try {
            await uploadWOPreparedBySignature(entryId, file);
            refresh();
            toast.success("Signature uploaded.");
        } catch (err) {
            toast.error(err.message);
        }
    };

    const handleSlabSigUpload = async (levelId, role, file) => {
        if (!file) return;
        try {
            await uploadWOSlabSignature(levelId, role, file);
            refresh();
            toast.success("Signature uploaded.");
        } catch (err) {
            toast.error(err.message);
        }
    };

    if (isLoading) return <main className="p-8">Loading Work Order approval settings…</main>;

    const users = data?.users || [];
    const levels = data?.levels || [];
    const preparedList = sigData?.prepared_by_list || [];

    const submit = e => {
        e.preventDefault();
        addLevel.mutate({
            id: editingId,
            body: {
                ...form,
                min_amount: Number(form.min_amount),
                max_amount: form.max_amount === "" ? null : Number(form.max_amount),
            },
        });
    };

    return (
        <main className="mx-auto max-w-6xl space-y-8 p-5 sm:p-8">
            <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(-1)}
                        className="gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="h-4 w-4" /> Back
                    </Button>
                    <div>
                        <h1 className="text-3xl font-extrabold">Work Order Approval &amp; Signature Settings</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Configure separate approval levels, Checked By, Approved By, and Prepared By signatures for Store Work Orders.
                        </p>
                    </div>
                </div>
            </div>

            {/* Add / Edit Level */}
            <section className="rounded-xl border bg-white p-5 shadow-card">
                <h2 className="text-lg font-bold">{editingId ? "Edit WO approval level" : "Add WO approval level"}</h2>
                <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2">
                    <label className="text-sm">
                        Level name
                        <input
                            required
                            value={form.name}
                            onChange={e => setForm({ ...form, name: e.target.value })}
                            className="mt-1 w-full rounded border p-2"
                            placeholder="Level 1"
                        />
                    </label>
                    <label className="text-sm">
                        Approval rule (if using multi-approver list)
                        <select
                            value={form.approval_rule}
                            onChange={e => setForm({ ...form, approval_rule: e.target.value })}
                            className="mt-1 w-full rounded border p-2"
                        >
                            <option value="any">Any One approver</option>
                            <option value="all">All approvers</option>
                        </select>
                    </label>
                    <label className="text-sm">
                        Minimum WO amount
                        <input
                            required
                            type="number"
                            min="0"
                            value={form.min_amount}
                            onChange={e => setForm({ ...form, min_amount: e.target.value })}
                            className="mt-1 w-full rounded border p-2"
                        />
                    </label>
                    <label className="text-sm">
                        Maximum WO amount <span className="text-muted-foreground">(blank = no limit)</span>
                        <input
                            type="number"
                            min="0"
                            value={form.max_amount}
                            onChange={e => setForm({ ...form, max_amount: e.target.value })}
                            className="mt-1 w-full rounded border p-2"
                        />
                    </label>
                    <label className="text-sm md:col-span-2">
                        Fallback Approvers (optional if Checked By / Approved By is configured below)
                        <select
                            multiple
                            value={form.approver_ids.map(String)}
                            onChange={e =>
                                setForm({
                                    ...form,
                                    approver_ids: [...e.target.selectedOptions].map(o => Number(o.value)),
                                })
                            }
                            className="mt-1 h-28 w-full rounded border p-2"
                        >
                            {users.map(user => (
                                <option key={user.id} value={user.id}>
                                    {user.name} — {user.email}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        <input
                            type="checkbox"
                            checked={form.is_enabled}
                            onChange={e => setForm({ ...form, is_enabled: e.target.checked })}
                        />{" "}
                        Enabled
                    </label>
                    <div className="flex justify-end gap-2">
                        {editingId && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setEditingId(null);
                                    setForm(empty);
                                }}
                            >
                                Cancel edit
                            </Button>
                        )}
                        <Button disabled={addLevel.isPending}>Save approval level</Button>
                    </div>
                </form>
            </section>

            {/* Configured Levels + Checked By / Approved By Signatories */}
            <section className="rounded-xl border bg-white p-5 shadow-card">
                <h2 className="text-lg font-bold">Configured Work Order Levels &amp; Approvers</h2>
                <div className="mt-4 space-y-4">
                    {levels.map(level => (
                        <div key={level.id} className="rounded-lg border p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                                <div>
                                    <span className="font-bold text-slate-900">{level.name}</span>
                                    <span className="ml-3 text-sm text-muted-foreground">
                                        {inr(level.min_amount)} – {inr(level.max_amount)}
                                    </span>
                                    <span className="ml-3 rounded-full bg-slate-100 px-2 py-0.5 text-xs">
                                        {level.is_enabled ? "Enabled" : "Disabled"}
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                            setEditingId(level.id);
                                            setForm({
                                                name: level.name,
                                                min_amount: level.min_amount,
                                                max_amount: level.max_amount ?? "",
                                                approver_ids: (level.approvers || []).map(a => a.id),
                                                approval_rule: level.approval_rule,
                                                is_enabled: level.is_enabled,
                                            });
                                            window.scrollTo({ top: 0, behavior: "smooth" });
                                        }}
                                    >
                                        Edit
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="text-destructive"
                                        onClick={() => {
                                            if (window.confirm("Delete this Work Order approval level?")) {
                                                removeLevel.mutate(level.id);
                                            }
                                        }}
                                    >
                                        Delete
                                    </Button>
                                </div>
                            </div>

                            <div className="grid gap-4 md:grid-cols-2">
                                <div className="rounded-md bg-slate-50 p-3 space-y-2">
                                    <p className="text-xs font-bold uppercase text-slate-600">Stage 1: Checked By</p>
                                    <select
                                        value={level.checked_by_user_id || ""}
                                        onChange={e =>
                                            setCheckedBy.mutate({
                                                levelId: level.id,
                                                user_id: e.target.value ? Number(e.target.value) : null,
                                            })
                                        }
                                        className="h-9 w-full rounded border bg-white px-2 text-sm"
                                    >
                                        <option value="">— Select Checked By User —</option>
                                        {users.map(u => (
                                            <option key={u.id} value={u.id}>
                                                {u.name}
                                            </option>
                                        ))}
                                    </select>
                                    <div className="flex items-center gap-3">
                                        {level.checked_by_signature_url && (
                                            <img
                                                src={resolveFileUrl(level.checked_by_signature_url)}
                                                alt="Checked By Sig"
                                                className="h-10 rounded border bg-white p-1"
                                            />
                                        )}
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100">
                                            <Upload className="h-3.5 w-3.5" /> Upload Signature
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={e => handleSlabSigUpload(level.id, "checked_by", e.target.files?.[0])}
                                            />
                                        </label>
                                    </div>
                                </div>

                                <div className="rounded-md bg-slate-50 p-3 space-y-2">
                                    <p className="text-xs font-bold uppercase text-slate-600">Stage 2: Approved By</p>
                                    <select
                                        value={level.approved_by_user_id || ""}
                                        onChange={e =>
                                            setApprovedBy.mutate({
                                                levelId: level.id,
                                                user_id: e.target.value ? Number(e.target.value) : null,
                                            })
                                        }
                                        className="h-9 w-full rounded border bg-white px-2 text-sm"
                                    >
                                        <option value="">— Select Approved By User —</option>
                                        {users.map(u => (
                                            <option key={u.id} value={u.id}>
                                                {u.name}
                                            </option>
                                        ))}
                                    </select>
                                    <div className="flex items-center gap-3">
                                        {level.approved_by_signature_url && (
                                            <img
                                                src={resolveFileUrl(level.approved_by_signature_url)}
                                                alt="Approved By Sig"
                                                className="h-10 rounded border bg-white p-1"
                                            />
                                        )}
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100">
                                            <Upload className="h-3.5 w-3.5" /> Upload Signature
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={e => handleSlabSigUpload(level.id, "approved_by", e.target.files?.[0])}
                                            />
                                        </label>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {!levels.length && (
                        <p className="py-6 text-center text-sm text-muted-foreground">
                            No Work Order approval levels configured. Work Orders are auto-approved until an enabled level is added.
                        </p>
                    )}
                </div>
            </section>

            {/* Prepared By Signatures */}
            <section className="rounded-xl border bg-white p-5 shadow-card space-y-4">
                <h2 className="text-lg font-bold">Work Order Prepared By Signatures</h2>
                <div className="flex flex-wrap gap-2">
                    <select
                        value={prepUserId}
                        onChange={e => setPrepUserId(e.target.value)}
                        className="h-10 min-w-[240px] rounded border px-3 text-sm"
                    >
                        <option value="">Select user to add...</option>
                        {users.map(u => (
                            <option key={u.id} value={u.id}>
                                {u.name} — {u.email}
                            </option>
                        ))}
                    </select>
                    <Button
                        type="button"
                        disabled={!prepUserId || addPrepared.isPending}
                        onClick={() => addPrepared.mutate({ user_id: Number(prepUserId) })}
                    >
                        Add Prepared By
                    </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {preparedList.map(item => (
                        <div key={item.id} className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                                <p className="font-semibold text-sm">{item.user_name}</p>
                                <div className="mt-2 flex items-center gap-2">
                                    {item.signature_url && (
                                        <img
                                            src={resolveFileUrl(item.signature_url)}
                                            alt={item.user_name}
                                            className="h-9 rounded border bg-slate-50 p-0.5"
                                        />
                                    )}
                                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-slate-50">
                                        <Upload className="h-3 w-3" /> Upload
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={e => handlePrepSigUpload(item.id, e.target.files?.[0])}
                                        />
                                    </label>
                                </div>
                            </div>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="text-destructive"
                                onClick={() => delPrepared.mutate(item.id)}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    ))}
                </div>
            </section>
        </main>
    );
}
