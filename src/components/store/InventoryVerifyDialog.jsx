import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, History, RefreshCw, ShieldCheck, Users, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    fetchInventoryVerifyStatus,
    submitInventoryVerification,
    updateInventoryVerifyConfig,
} from "@/lib/api";
import { toast } from "sonner";

function fmtDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

function fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

export default function InventoryVerifyDialog({ open, onOpenChange, isSuperAdmin = false }) {
    const queryClient = useQueryClient();
    const [tab, setTab] = useState("verify");
    const [remarks, setRemarks] = useState("");
    const [selectedIds, setSelectedIds] = useState([]);
    const [renewDays, setRenewDays] = useState("7");
    const [userSearch, setUserSearch] = useState("");

    const { data, isLoading } = useQuery({
        queryKey: ["inventory-verify-status"],
        queryFn: fetchInventoryVerifyStatus,
        enabled: open,
    });

    useEffect(() => {
        if (!open || !data) return;
        setSelectedIds(Array.isArray(data.verifier_user_ids) ? [...data.verifier_user_ids] : []);
        setRenewDays(String(data.renew_days || 7));
    }, [open, data]);

    const verifyMut = useMutation({
        mutationFn: () => submitInventoryVerification({ remarks }),
        onSuccess: () => {
            toast.success(`Inventory verified! Valid for ${data?.renew_days || 7} days.`);
            setRemarks("");
            queryClient.invalidateQueries({ queryKey: ["inventory-verify-status"] });
        },
        onError: (err) => toast.error(err?.message || "Verification failed."),
    });

    const configMut = useMutation({
        mutationFn: () =>
            updateInventoryVerifyConfig({
                verifier_user_ids: selectedIds,
                renew_days: Math.max(1, Number(renewDays) || 7),
            }),
        onSuccess: () => {
            toast.success("Inventory verification settings saved.");
            queryClient.invalidateQueries({ queryKey: ["inventory-verify-status"] });
        },
        onError: (err) => toast.error(err?.message || "Failed to save settings."),
    });

    const cur = data?.current_user || {};
    const verifiers = data?.verifiers || [];
    const history = data?.history || [];
    const availableUsers = data?.available_users || [];
    const cycleDays = data?.renew_days || 7;

    const filteredUsers = availableUsers.filter((u) => {
        const q = userSearch.trim().toLowerCase();
        if (!q) return true;
        return `${u.name || ""} ${u.email || ""} ${u.role || ""}`.toLowerCase().includes(q);
    });

    const toggleUser = (uid) => {
        setSelectedIds((prev) =>
            prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <ShieldCheck className="h-5 w-5 text-emerald-600" />
                        Inventory Verification (Auto-Renew Every {cycleDays} Days)
                    </DialogTitle>
                    <DialogDescription>
                        Authorized users verify inventory stock periodically. Every verification stays valid for {cycleDays} days and automatically resets for renewal afterwards.
                    </DialogDescription>
                </DialogHeader>

                {/* Tabs */}
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1">
                    <button
                        type="button"
                        onClick={() => setTab("verify")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            tab === "verify" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify Status ({data?.verified_count ?? 0}/{data?.total_verifiers ?? 0})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("history")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            tab === "history" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                        <History className="h-3.5 w-3.5" />
                        Verify History ({history.length})
                    </button>
                    {isSuperAdmin && (
                        <button
                            type="button"
                            onClick={() => setTab("settings")}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                                tab === "settings" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            <Users className="h-3.5 w-3.5" />
                            Super Admin Settings
                        </button>
                    )}
                </div>

                {isLoading ? (
                    <div className="py-10 text-center text-sm text-slate-500">Loading verification details...</div>
                ) : tab === "verify" ? (
                    <div className="space-y-4">
                        {/* Overall Status Summary */}
                        <div className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                            data?.all_verified
                                ? "border-emerald-200 bg-emerald-50"
                                : "border-amber-200 bg-amber-50"
                        }`}>
                            <div className="flex items-center gap-2.5">
                                {data?.all_verified ? (
                                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                                ) : (
                                    <Clock className="h-5 w-5 text-amber-600 shrink-0" />
                                )}
                                <div>
                                    <p className={`text-sm font-bold ${data?.all_verified ? "text-emerald-900" : "text-amber-900"}`}>
                                        {data?.total_verifiers === 0
                                            ? "No Verifiers Configured Yet"
                                            : data?.all_verified
                                                ? "Inventory Fully Verified"
                                                : `Verification Pending (${data?.verified_count}/${data?.total_verifiers} Verified)`}
                                    </p>
                                    <p className="text-xs text-slate-600">
                                        {data?.next_renew_at
                                            ? `Next renewal due: ${fmtDate(data.next_renew_at)}`
                                            : `Verification cycle: Renews every ${cycleDays} days`}
                                    </p>
                                </div>
                            </div>
                            {isSuperAdmin && data?.total_verifiers === 0 && (
                                <Button size="sm" variant="outline" onClick={() => setTab("settings")}>
                                    Select Verifiers
                                </Button>
                            )}
                        </div>

                        {/* Verifier List */}
                        {verifiers.length > 0 && (
                            <div className="rounded-xl border border-slate-200 overflow-hidden">
                                <div className="bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-600 border-b">
                                    Authorized Verifiers
                                </div>
                                <div className="divide-y divide-slate-100">
                                    {verifiers.map((v) => (
                                        <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                                            <div>
                                                <p className="font-semibold text-slate-900">{v.name}</p>
                                                <p className="text-xs text-slate-500">{v.email}</p>
                                                {v.last_remarks && v.is_verified && (
                                                    <p className="mt-0.5 text-[11px] text-slate-600 italic">“{v.last_remarks}”</p>
                                                )}
                                            </div>
                                            <div className="text-right">
                                                {v.is_verified ? (
                                                    <>
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                                                            <CheckCircle2 className="h-3 w-3" />
                                                            Verified ({v.days_remaining}d left)
                                                        </span>
                                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                                            {fmtDateTime(v.verified_at)} · Renew: {fmtDate(v.expires_at)}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                                            <RefreshCw className="h-3 w-3" />
                                                            {v.verified_at ? "Renewal Due" : "Pending"}
                                                        </span>
                                                        {v.expires_at && (
                                                            <p className="mt-0.5 text-[11px] text-slate-500">
                                                                Last expired: {fmtDate(v.expires_at)}
                                                            </p>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Current User Action Box */}
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                            {cur.is_authorized_verifier ? (
                                cur.is_verified ? (
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2 text-emerald-800 text-sm font-semibold">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                            <span>
                                                You verified this inventory on {fmtDateTime(cur.verified_at)}. Next renewal in{" "}
                                                <strong>{cur.days_remaining} day{cur.days_remaining === 1 ? "" : "s"}</strong> ({fmtDate(cur.expires_at)}).
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        <label className="block text-xs font-semibold text-slate-700">
                                            Verification Remarks (Optional)
                                        </label>
                                        <textarea
                                            value={remarks}
                                            onChange={(e) => setRemarks(e.target.value)}
                                            rows={2}
                                            placeholder="e.g., Physical stock checked and verified ok..."
                                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                                        />
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs text-slate-500">
                                                Valid for <strong>{cycleDays} days</strong> from now.
                                            </span>
                                            <Button
                                                onClick={() => verifyMut.mutate()}
                                                disabled={verifyMut.isPending}
                                                className="bg-emerald-600 text-white hover:bg-emerald-700"
                                            >
                                                <ShieldCheck className="mr-1.5 h-4 w-4" />
                                                {verifyMut.isPending ? "Verifying..." : "Verify Inventory Now"}
                                            </Button>
                                        </div>
                                    </div>
                                )
                            ) : (
                                <div className="flex items-center gap-2 text-xs text-slate-600">
                                    <AlertCircle className="h-4 w-4 text-slate-400 shrink-0" />
                                    <span>
                                        Your User ID is not in the authorized verifier list yet.{" "}
                                        {isSuperAdmin ? "Select your or another user's ID from the Super Admin Settings tab." : "Ask the Super Admin to add you in Verify Settings."}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                ) : tab === "history" ? (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[55vh] overflow-y-auto">
                        <table className="w-full text-sm">
                            <thead className="sticky top-0 bg-slate-100 text-xs font-bold uppercase tracking-wider text-slate-600 border-b">
                                <tr>
                                    <th className="px-3 py-2.5 text-center w-12">S.No.</th>
                                    <th className="px-3 py-2.5 text-left">Verified By</th>
                                    <th className="px-3 py-2.5 text-left">Verified Date & Time</th>
                                    <th className="px-3 py-2.5 text-left">Renewal Date</th>
                                    <th className="px-3 py-2.5 text-left">Remarks</th>
                                    <th className="px-3 py-2.5 text-center">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {history.length > 0 ? (
                                    history.map((h, i) => (
                                        <tr key={h.id || i} className="hover:bg-slate-50">
                                            <td className="px-3 py-2.5 text-center text-slate-500">{i + 1}</td>
                                            <td className="px-3 py-2.5">
                                                <p className="font-semibold text-slate-900">{h.user_name}</p>
                                                <p className="text-[11px] text-slate-500">{h.user_email}</p>
                                            </td>
                                            <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">{fmtDateTime(h.verified_at)}</td>
                                            <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">{fmtDate(h.expires_at)}</td>
                                            <td className="px-3 py-2.5 text-xs text-slate-600">{h.remarks || "—"}</td>
                                            <td className="px-3 py-2.5 text-center">
                                                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                                    h.is_active
                                                        ? "bg-emerald-100 text-emerald-800"
                                                        : "bg-slate-200 text-slate-700"
                                                }`}>
                                                    {h.is_active ? `Active (${h.days_remaining}d left)` : "Expired"}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={6} className="p-8 text-center text-slate-500">
                                            No verification history yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                                    Auto-Renew Cycle (Days)
                                </label>
                                <p className="text-[11px] text-slate-500">
                                    Kitne din baad verification dobara renew hogi (default: 7 days).
                                </p>
                            </div>
                            <input
                                type="number"
                                min={1}
                                max={365}
                                value={renewDays}
                                onChange={(e) => setRenewDays(e.target.value)}
                                className="h-9 w-24 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                            />
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                    Select Authorized Verifiers ({selectedIds.length} Selected)
                                </span>
                                <input
                                    type="text"
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Search user..."
                                    className="h-8 w-56 rounded-md border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-500"
                                />
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 p-3">
                                {filteredUsers.map((u) => {
                                    const checked = selectedIds.includes(u.id);
                                    return (
                                        <label
                                            key={u.id}
                                            className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition ${
                                                checked
                                                    ? "border-emerald-300 bg-emerald-50 text-slate-900"
                                                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                                            }`}
                                        >
                                            <Checkbox checked={checked} onCheckedChange={() => toggleUser(u.id)} />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-semibold">{u.name}</p>
                                                <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="flex justify-end pt-2 border-t">
                            <Button
                                onClick={() => configMut.mutate()}
                                disabled={configMut.isPending}
                                className="bg-slate-900 text-white hover:bg-slate-800"
                            >
                                {configMut.isPending ? "Saving..." : "Save Verify Settings"}
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
