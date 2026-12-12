import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    Download,
    Eye,
    ArrowLeft,
    CalendarDays,
    PlusCircle,
    Search,
    RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRLeaveBalances,
    exportHRLeaveBalancesExcel,
    fetchHREmployeeLeaveDetails,
    adjustHREmployeeLeave,
} from "@/lib/api";

const YEAR_OPTIONS = [2027, 2028, 2029, 2030];

export default function HRLeaveBalanceModal({
    open,
    onClose,
    groups = [],
    locations = [],
    defaultYear = 2027,
}) {
    const queryClient = useQueryClient();
    const initialYear = Math.max(2027, Number(defaultYear) || 2027);

    const [year, setYear] = useState(initialYear);
    const [searchName, setSearchName] = useState("");
    const [searchCode, setSearchCode] = useState("");
    const [groupFilter, setGroupFilter] = useState("");
    const [locationFilter, setLocationFilter] = useState("");
    const [exporting, setExporting] = useState(false);

    // Employee Leave Details state
    const [selectedEmpId, setSelectedEmpId] = useState(null);
    const [detailYear, setDetailYear] = useState(initialYear);
    const [txTypeFilter, setTxTypeFilter] = useState("ALL");

    // Manual Adjustment state
    const [adjLeaveType, setAdjLeaveType] = useState("PL");
    const [adjAction, setAdjAction] = useState("Adjustment");
    const [adjDays, setAdjDays] = useState("");
    const [adjDate, setAdjDate] = useState(`${initialYear}-01-01`);
    const [adjReason, setAdjReason] = useState("");

    const queryParams = useMemo(
        () => ({
            year,
            search: searchName || undefined,
            employee_code: searchCode || undefined,
            group_name: groupFilter || undefined,
            location: locationFilter || undefined,
        }),
        [year, searchName, searchCode, groupFilter, locationFilter]
    );

    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: ["hr-leave-balances", queryParams],
        queryFn: () => fetchHRLeaveBalances(queryParams),
        enabled: open && !selectedEmpId,
    });

    const {
        data: empDetails,
        isLoading: detailsLoading,
        refetch: refetchDetails,
    } = useQuery({
        queryKey: ["hr-leave-employee-details", selectedEmpId, detailYear, txTypeFilter],
        queryFn: () =>
            fetchHREmployeeLeaveDetails(selectedEmpId, {
                year: detailYear,
                leave_type: txTypeFilter === "ALL" ? undefined : txTypeFilter,
            }),
        enabled: open && Boolean(selectedEmpId),
    });

    const adjustMutation = useMutation({
        mutationFn: adjustHREmployeeLeave,
        onSuccess: () => {
            toast.success("Leave adjustment saved successfully.");
            setAdjDays("");
            setAdjReason("");
            refetchDetails();
            queryClient.invalidateQueries({ queryKey: ["hr-leave-balances"] });
            queryClient.invalidateQueries({ queryKey: ["hr-leave-popup"] });
        },
        onError: (err) => {
            toast.error(err?.message || "Failed to adjust leave balance.");
        },
    });

    const handleExport = async () => {
        try {
            setExporting(true);
            await exportHRLeaveBalancesExcel(queryParams);
            toast.success(`Exported Leave Balance ${year} Excel`);
        } catch (err) {
            toast.error(err?.message || "Excel export failed");
        } finally {
            setExporting(false);
        }
    };

    const handleOpenDetails = (empId) => {
        setSelectedEmpId(empId);
        setDetailYear(year);
        setTxTypeFilter("ALL");
        setAdjDate(`${year}-01-01`);
    };

    const handleAdjustSubmit = (e) => {
        e.preventDefault();
        const num = Number(adjDays);
        if (!num || Number.isNaN(num)) {
            toast.error("Please enter valid adjustment days (e.g. 1, 1.5, -1).");
            return;
        }
        if (!adjReason.trim()) {
            toast.error("Reason is required for manual adjustment.");
            return;
        }
        adjustMutation.mutate({
            employee_id: selectedEmpId,
            leave_type: adjLeaveType,
            calendar_year: detailYear,
            adjustment_days: num,
            adjustment_date: adjDate || undefined,
            reason: adjReason.trim(),
            transaction_type: adjAction,
        });
    };

    const employees = data?.employees || [];

    return (
        <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
            <DialogContent className="max-w-7xl w-[96vw] max-h-[92vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="px-6 py-4 border-b border-border bg-muted/30 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            {selectedEmpId && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSelectedEmpId(null)}
                                    className="h-8 text-xs"
                                >
                                    <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back
                                </Button>
                            )}
                            <div>
                                <DialogTitle className="text-base font-bold flex items-center gap-2">
                                    <CalendarDays className="h-5 w-5 text-blue-600" />
                                    {selectedEmpId
                                        ? `Employee Leave Details – ${empDetails?.employee?.name || ""}`
                                        : "Employee Leave Balance Summary"}
                                </DialogTitle>
                                <DialogDescription className="text-xs">
                                    {selectedEmpId
                                        ? `Code: ${empDetails?.employee?.employee_code || ""} • Paid Leave (PL) & Casual Leave (CCL) – Effective 1 Jan 2027`
                                        : "Paid Leave (1.5/month on 20+ days, carry forward) & Casual Leave (1 per 52 days, max 7/year, expires 31 Dec)"}
                                </DialogDescription>
                            </div>
                        </div>

                        {!selectedEmpId && (
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => refetch()}
                                    disabled={isFetching}
                                    className="h-8 text-xs"
                                >
                                    <RefreshCw className={`h-3.5 w-3.5 mr-1 ${isFetching ? "animate-spin" : ""}`} />
                                    Refresh
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={handleExport}
                                    disabled={exporting || isLoading}
                                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                    <Download className="h-3.5 w-3.5 mr-1.5" />
                                    {exporting ? "Exporting..." : "Export Excel"}
                                </Button>
                            </div>
                        )}
                    </div>
                </DialogHeader>

                {!selectedEmpId ? (
                    <div className="flex-1 flex flex-col overflow-hidden p-4 space-y-3">
                        {/* Filters */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 bg-muted/20 p-3 rounded-lg border border-border text-xs">
                            <div>
                                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                    Employee Name
                                </label>
                                <div className="relative">
                                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-2 text-muted-foreground" />
                                    <Input
                                        value={searchName}
                                        onChange={(e) => setSearchName(e.target.value)}
                                        placeholder="Search name..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                    Employee Code
                                </label>
                                <Input
                                    value={searchCode}
                                    onChange={(e) => setSearchCode(e.target.value)}
                                    placeholder="e.g. JB-001"
                                    className="h-8 text-xs"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                    Group Name
                                </label>
                                <select
                                    value={groupFilter}
                                    onChange={(e) => setGroupFilter(e.target.value)}
                                    className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs"
                                >
                                    <option value="">All Groups</option>
                                    {groups.map((g) => (
                                        <option key={g.id || g.name} value={g.name}>
                                            {g.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                    Location
                                </label>
                                <select
                                    value={locationFilter}
                                    onChange={(e) => setLocationFilter(e.target.value)}
                                    className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs"
                                >
                                    <option value="">All Locations</option>
                                    {locations.map((loc) => (
                                        <option key={loc.id || loc.name} value={loc.name}>
                                            {loc.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                    Year
                                </label>
                                <select
                                    value={year}
                                    onChange={(e) => setYear(Number(e.target.value))}
                                    className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                                >
                                    {YEAR_OPTIONS.map((y) => (
                                        <option key={y} value={y}>
                                            {y}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Leave Balance Table */}
                        <div className="flex-1 overflow-auto rounded-lg border border-border">
                            <table className="w-full text-xs border-collapse">
                                <thead className="sticky top-0 bg-muted z-10 border-b border-border text-[11px]">
                                    <tr>
                                        <th className="p-2.5 text-left font-bold whitespace-nowrap">S.No.</th>
                                        <th className="p-2.5 text-left font-bold whitespace-nowrap">Employee Name</th>
                                        <th className="p-2.5 text-left font-bold whitespace-nowrap">Employee Code</th>
                                        <th className="p-2.5 text-left font-bold whitespace-nowrap">Group Name</th>
                                        <th className="p-2.5 text-left font-bold whitespace-nowrap">Location</th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Opening
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Earned
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Used
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-100/80 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200">
                                            PL Remaining
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30">
                                            CL Earned
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30">
                                            CL Used
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-100/80 dark:bg-teal-900/40 text-teal-800 dark:text-teal-200">
                                            CL Remaining
                                        </th>
                                        <th className="p-2.5 text-center font-bold whitespace-nowrap">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLoading ? (
                                        <tr>
                                            <td colSpan={13} className="p-8 text-center text-muted-foreground">
                                                Calculating leave balances for {year}...
                                            </td>
                                        </tr>
                                    ) : employees.length === 0 ? (
                                        <tr>
                                            <td colSpan={13} className="p-8 text-center text-muted-foreground">
                                                No employees found matching filters.
                                            </td>
                                        </tr>
                                    ) : (
                                        employees.map((row) => (
                                            <tr
                                                key={row.employee_id}
                                                className="border-b border-border/60 hover:bg-muted/40 transition-colors"
                                            >
                                                <td className="p-2.5 text-muted-foreground">{row.s_no}</td>
                                                <td className="p-2.5 font-semibold whitespace-nowrap">{row.employee_name}</td>
                                                <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{row.employee_code}</td>
                                                <td className="p-2.5 whitespace-nowrap">{row.group_name || "—"}</td>
                                                <td className="p-2.5 whitespace-nowrap">{row.location || "—"}</td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_opening_balance}</td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_earned}</td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-blue-700 dark:text-blue-300 bg-blue-50/40 dark:bg-blue-950/20">
                                                    {row.pl_remaining}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.ccl_earned}</td>
                                                <td className="p-2.5 text-right tabular-nums">{row.ccl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-teal-700 dark:text-teal-300 bg-teal-50/40 dark:bg-teal-950/20">
                                                    {row.ccl_remaining}
                                                </td>
                                                <td className="p-2.5 text-center">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleOpenDetails(row.employee_id)}
                                                        className="h-7 px-2.5 text-[11px]"
                                                    >
                                                        <Eye className="h-3 w-3 mr-1" /> View Details
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    /* EMPLOYEE LEAVE DETAILS VIEW */
                    <div className="flex-1 overflow-auto p-5 space-y-5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <span className="font-semibold text-muted-foreground">Year:</span>
                                <select
                                    value={detailYear}
                                    onChange={(e) => {
                                        const y = Number(e.target.value);
                                        setDetailYear(y);
                                        setAdjDate(`${y}-01-01`);
                                    }}
                                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                                >
                                    {YEAR_OPTIONS.map((y) => (
                                        <option key={y} value={y}>
                                            {y}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                                Joining Date: <b>{empDetails?.employee?.date_of_joining || "—"}</b> • Group:{" "}
                                <b>{empDetails?.employee?.group_name || "—"}</b> • Location:{" "}
                                <b>{empDetails?.employee?.location || "—"}</b>
                            </div>
                        </div>

                        {detailsLoading || !empDetails ? (
                            <div className="p-10 text-center text-muted-foreground">Loading employee leave profile...</div>
                        ) : (
                            <>
                                {/* A & B: Paid Leave + Casual Leave Summaries */}
                                <div className="grid md:grid-cols-2 gap-4">
                                    {/* A. Paid Leave Summary */}
                                    <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="font-bold text-sm text-blue-900 dark:text-blue-200">
                                                A. Paid Leave (PL) Summary ({detailYear})
                                            </h3>
                                            <Badge className="bg-blue-600 text-white">
                                                Remaining: {empDetails.paid_leave_summary.remaining_balance}
                                            </Badge>
                                        </div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Opening Balance</p>
                                                <p className="text-sm font-bold">{empDetails.paid_leave_summary.opening_balance}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Total Earned</p>
                                                <p className="text-sm font-bold text-emerald-600">{empDetails.paid_leave_summary.total_earned}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Total Used</p>
                                                <p className="text-sm font-bold text-rose-600">{empDetails.paid_leave_summary.total_used}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Adjustments</p>
                                                <p className="text-sm font-bold">{empDetails.paid_leave_summary.adjustments}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Prev Year Carry Fwd</p>
                                                <p className="text-sm font-bold">{empDetails.paid_leave_summary.previous_year_carry_forward}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Encashed</p>
                                                <p className="text-sm font-bold">{empDetails.paid_leave_summary.encashed || 0}</p>
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[11px] font-semibold mb-1.5">Monthly Earned Leave ({detailYear})</p>
                                            {empDetails.paid_leave_summary.monthly_earned.length === 0 ? (
                                                <p className="text-[11px] text-muted-foreground">No monthly PL credits earned yet in {detailYear}.</p>
                                            ) : (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {empDetails.paid_leave_summary.monthly_earned.map((m) => (
                                                        <Badge key={m.month} variant="outline" className="text-[10px] bg-background">
                                                            {m.month_name}: +{m.earned_days}
                                                        </Badge>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* B. Casual Leave Summary */}
                                    <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/40 dark:bg-teal-950/20 p-4 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="font-bold text-sm text-teal-900 dark:text-teal-200">
                                                B. Casual Leave (CCL) Summary ({detailYear})
                                            </h3>
                                            <Badge className="bg-teal-600 text-white">
                                                Remaining: {empDetails.casual_leave_summary.remaining_balance}
                                            </Badge>
                                        </div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Eligible Days</p>
                                                <p className="text-sm font-bold">{empDetails.casual_leave_summary.eligible_days_completed}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Total Earned CL</p>
                                                <p className="text-sm font-bold text-emerald-600">
                                                    {empDetails.casual_leave_summary.total_earned} / {empDetails.casual_leave_summary.annual_cap}
                                                </p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Total Used CL</p>
                                                <p className="text-sm font-bold text-rose-600">{empDetails.casual_leave_summary.total_used}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Adjustments</p>
                                                <p className="text-sm font-bold">{empDetails.casual_leave_summary.adjustments}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Expired (31 Dec)</p>
                                                <p className="text-sm font-bold text-amber-600">{empDetails.casual_leave_summary.expired}</p>
                                            </div>
                                            <div className="bg-background rounded-lg p-2.5 border">
                                                <p className="text-[10px] text-muted-foreground">Next Credit Due</p>
                                                <p className="text-sm font-bold">
                                                    {empDetails.casual_leave_summary.next_credit_due > 0
                                                        ? `${empDetails.casual_leave_summary.next_credit_due} days`
                                                        : "Max Reached"}
                                                </p>
                                            </div>
                                        </div>
                                        <p className="text-[11px] text-muted-foreground">
                                            Rule: 1 CL per 52 eligible days (max 7/year). Unused CL expires on 31 Dec {detailYear}.
                                        </p>
                                    </div>
                                </div>

                                {/* Admin Manual Adjustment Form */}
                                <form
                                    onSubmit={handleAdjustSubmit}
                                    className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
                                >
                                    <div className="flex items-center gap-2 font-bold text-xs">
                                        <PlusCircle className="h-4 w-4 text-primary" />
                                        Admin Manual Leave Adjustment / Encashment ({detailYear})
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-2.5 items-end">
                                        <div>
                                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                                Leave Type
                                            </label>
                                            <select
                                                value={adjLeaveType}
                                                onChange={(e) => setAdjLeaveType(e.target.value)}
                                                className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                                            >
                                                <option value="PL">Paid Leave (PL)</option>
                                                <option value="CCL">Casual Leave (CCL)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                                Action
                                            </label>
                                            <select
                                                value={adjAction}
                                                onChange={(e) => setAdjAction(e.target.value)}
                                                className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                                            >
                                                <option value="Adjustment">Adjustment (+/-)</option>
                                                {adjLeaveType === "PL" && <option value="Encashment">Encashment</option>}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                                Days (+/-)
                                            </label>
                                            <Input
                                                type="number"
                                                step="0.5"
                                                placeholder="e.g. 1.5 or -1"
                                                value={adjDays}
                                                onChange={(e) => setAdjDays(e.target.value)}
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                                Date
                                            </label>
                                            <Input
                                                type="date"
                                                value={adjDate}
                                                onChange={(e) => setAdjDate(e.target.value)}
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                                Reason
                                            </label>
                                            <Input
                                                placeholder="Reason for adjustment..."
                                                value={adjReason}
                                                onChange={(e) => setAdjReason(e.target.value)}
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                        <Button
                                            type="submit"
                                            size="sm"
                                            disabled={adjustMutation.isPending}
                                            className="h-8 text-xs"
                                        >
                                            {adjustMutation.isPending ? "Saving..." : "Apply"}
                                        </Button>
                                    </div>
                                </form>

                                {/* C. Leave Transaction History */}
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h3 className="font-bold text-sm">C. Leave Transaction History ({detailYear})</h3>
                                        <div className="flex items-center gap-1.5">
                                            {["ALL", "PL", "CCL"].map((t) => (
                                                <Button
                                                    key={t}
                                                    size="sm"
                                                    variant={txTypeFilter === t ? "default" : "outline"}
                                                    onClick={() => setTxTypeFilter(t)}
                                                    className="h-7 px-2.5 text-[11px]"
                                                >
                                                    {t === "ALL" ? "All" : t === "PL" ? "Paid Leave (PL)" : "Casual Leave (CCL)"}
                                                </Button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="overflow-auto rounded-lg border border-border max-h-72">
                                        <table className="w-full text-xs border-collapse">
                                            <thead className="sticky top-0 bg-muted border-b border-border text-[11px]">
                                                <tr>
                                                    <th className="p-2 text-left font-bold">Date</th>
                                                    <th className="p-2 text-left font-bold">Leave Type</th>
                                                    <th className="p-2 text-left font-bold">Transaction Type</th>
                                                    <th className="p-2 text-right font-bold">Earned Days</th>
                                                    <th className="p-2 text-right font-bold">Used Days</th>
                                                    <th className="p-2 text-right font-bold">Balance After</th>
                                                    <th className="p-2 text-left font-bold">Remarks</th>
                                                    <th className="p-2 text-left font-bold">Updated By</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {empDetails.transactions.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={8} className="p-6 text-center text-muted-foreground">
                                                            No leave transactions recorded for {detailYear}.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    empDetails.transactions.map((tx) => (
                                                        <tr key={tx.id} className="border-b border-border/60">
                                                            <td className="p-2 whitespace-nowrap">{tx.date}</td>
                                                            <td className="p-2">
                                                                <Badge
                                                                    variant="outline"
                                                                    className={
                                                                        tx.leave_type === "PL"
                                                                            ? "border-blue-300 text-blue-700"
                                                                            : "border-teal-300 text-teal-700"
                                                                    }
                                                                >
                                                                    {tx.leave_type}
                                                                </Badge>
                                                            </td>
                                                            <td className="p-2 font-medium">{tx.transaction_type}</td>
                                                            <td className="p-2 text-right text-emerald-600 font-semibold">
                                                                {tx.earned_days > 0 ? `+${tx.earned_days}` : "—"}
                                                            </td>
                                                            <td className="p-2 text-right text-rose-600 font-semibold">
                                                                {tx.used_days > 0 ? `-${tx.used_days}` : "—"}
                                                            </td>
                                                            <td className="p-2 text-right font-bold">{tx.balance_after}</td>
                                                            <td className="p-2 max-w-xs truncate" title={tx.remarks}>
                                                                {tx.remarks}
                                                            </td>
                                                            <td className="p-2 whitespace-nowrap">{tx.updated_by}</td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                )}

                <DialogFooter className="px-6 py-3 border-t border-border bg-muted/20 shrink-0">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
