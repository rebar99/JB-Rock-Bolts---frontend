import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCircle2, XCircle, Lock } from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRAttendanceChangeRequests,
    approveHRAttendanceChangeRequest,
    rejectHRAttendanceChangeRequest,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";

export default function HRAttendanceApprovalBanner() {
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const { data: resp } = useQuery({
        queryKey: ["hr-att-change-requests", "pending"],
        queryFn: () => fetchHRAttendanceChangeRequests("pending"),
        refetchInterval: 15_000,
        refetchOnWindowFocus: true,
    });

    const canApprove = Boolean(resp?.can_approve);
    const pendingList = Array.isArray(resp?.requests) ? resp.requests : [];
    const pendingCount = Number(resp?.pending_count || pendingList.length || 0);

    if (!canApprove || pendingCount === 0) return null;

    const latest = pendingList[0];

    const handleApprove = async (id) => {
        setBusyId(id);
        try {
            await approveHRAttendanceChangeRequest(id);
            toast.success("Approved! Attendance has been automatically updated.");
            queryClient.invalidateQueries({ queryKey: ["hr-att-change-requests"] });
            queryClient.invalidateQueries({ queryKey: ["hr-attendance"] });
            queryClient.invalidateQueries({ queryKey: ["hr-dashboard"] });
            if (pendingList.length <= 1) setOpen(false);
        } catch (err) {
            toast.error(err?.message || "Failed to approve request.");
        } finally {
            setBusyId(null);
        }
    };

    const handleReject = async (id) => {
        setBusyId(id);
        try {
            await rejectHRAttendanceChangeRequest(id);
            toast.success("Request rejected.");
            queryClient.invalidateQueries({ queryKey: ["hr-att-change-requests"] });
            if (pendingList.length <= 1) setOpen(false);
        } catch (err) {
            toast.error(err?.message || "Failed to reject request.");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <>
            <div className="mb-4 rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-amber-950 dark:text-amber-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="relative mt-0.5 shrink-0">
                        <Bell className="h-5 w-5 text-amber-600" />
                        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-600 animate-ping" />
                        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-600" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-sm font-bold flex flex-wrap items-center gap-2">
                            <span>
                                {pendingCount} Attendance Change Approval{pendingCount > 1 ? "s" : ""} Pending
                            </span>
                            <span className="inline-flex rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                Action Required
                            </span>
                        </div>
                        {latest && (
                            <p className="text-xs text-amber-900/90 dark:text-amber-200 mt-0.5 truncate">
                                Latest: <b>{latest.employee_name}</b> ({latest.attendance_date}) —{" "}
                                <b>{latest.old_status} → {latest.new_status}</b>
                                {latest.new_leave_duration === 0.5 ? " (Half Day)" : ""}
                                {latest.reason ? ` · "${latest.reason}"` : ""} · by {latest.requested_by_name}
                            </p>
                        )}
                    </div>
                </div>

                <Button
                    size="sm"
                    onClick={() => setOpen(true)}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                >
                    <Lock className="mr-1.5 h-3.5 w-3.5" />
                    Review &amp; Approve ({pendingCount})
                </Button>
            </div>

            {open && (
                <Dialog open={true} onOpenChange={(v) => !v && setOpen(false)}>
                    <DialogContent className="sm:max-w-3xl max-h-[85vh] flex flex-col">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-base">
                                <Bell className="h-4 w-4 text-amber-600" />
                                Pending Attendance Change Approvals ({pendingCount})
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                Approving a request automatically updates the employee&apos;s locked attendance record.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="flex-1 overflow-y-auto border rounded-lg">
                            <table className="w-full text-xs">
                                <thead className="bg-muted/60 sticky top-0 text-left">
                                    <tr>
                                        <th className="p-2.5 font-semibold">Employee</th>
                                        <th className="p-2.5 font-semibold">Date</th>
                                        <th className="p-2.5 font-semibold">Change</th>
                                        <th className="p-2.5 font-semibold">Reason</th>
                                        <th className="p-2.5 font-semibold">Requested By</th>
                                        <th className="p-2.5 font-semibold">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {pendingList.map((r) => (
                                        <tr key={r.id} className="hover:bg-muted/30">
                                            <td className="p-2.5">
                                                <div className="font-semibold">{r.employee_name}</div>
                                                <div className="text-[11px] text-muted-foreground">{r.employee_code}</div>
                                            </td>
                                            <td className="p-2.5 whitespace-nowrap">{r.attendance_date}</td>
                                            <td className="p-2.5 whitespace-nowrap font-semibold">
                                                <span className="text-muted-foreground">{r.old_status}</span>
                                                <span className="mx-1">→</span>
                                                <span className="text-primary">
                                                    {r.new_status}{r.new_leave_duration === 0.5 ? " (0.5)" : ""}
                                                </span>
                                            </td>
                                            <td className="p-2.5 max-w-[220px]">{r.reason}</td>
                                            <td className="p-2.5 whitespace-nowrap">{r.requested_by_name}</td>
                                            <td className="p-2.5 whitespace-nowrap">
                                                <div className="flex items-center gap-1.5">
                                                    <Button
                                                        size="sm"
                                                        onClick={() => handleApprove(r.id)}
                                                        disabled={busyId === r.id}
                                                        className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                                    >
                                                        <CheckCircle2 className="mr-1 h-3 w-3" />
                                                        Approve
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleReject(r.id)}
                                                        disabled={busyId === r.id}
                                                        className="h-7 px-2 text-[11px] border-red-300 text-red-700 hover:bg-red-50"
                                                    >
                                                        <XCircle className="mr-1 h-3 w-3" />
                                                        Reject
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
