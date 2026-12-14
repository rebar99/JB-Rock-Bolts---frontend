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
    Pencil,
    CalendarDays,
    Search,
    RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRLeaveBalances,
    exportHRLeaveBalancesExcel,
    manualEditHRLeaveBalance,
} from "@/lib/api";

const YEAR_OPTIONS = [2026, 2027, 2028, 2029, 2030];

const MONTH_OPTIONS = [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
];

const roundLeave = (val) => Math.round((Number(val) || 0) * 100) / 100;

export default function HRLeaveBalanceModal({
    open,
    onClose,
    groups = [],
    locations = [],
    defaultYear = 2026,
}) {
    const queryClient = useQueryClient();
    const initialYear = Math.max(2026, Number(defaultYear) || 2026);
    const now = new Date();

    const [mode, setMode] = useState("year"); // "year" | "month"
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(initialYear);
    const [searchName, setSearchName] = useState("");
    const [searchCode, setSearchCode] = useState("");
    const [groupFilter, setGroupFilter] = useState("");
    const [locationFilter, setLocationFilter] = useState("");
    const [exporting, setExporting] = useState(false);

    // Manual Edit dialog state
    const [editingRow, setEditingRow] = useState(null);
    const [editPlOpening, setEditPlOpening] = useState("0");
    const [editPlAdj, setEditPlAdj] = useState("");
    const [editClAdj, setEditClAdj] = useState("");
    const [editReason, setEditReason] = useState("");

    const queryParams = useMemo(
        () => ({
            mode,
            year,
            month: mode === "month" ? month : undefined,
            search: searchName || undefined,
            employee_code: searchCode || undefined,
            group_name: groupFilter || undefined,
            location: locationFilter || undefined,
        }),
        [mode, year, month, searchName, searchCode, groupFilter, locationFilter]
    );

    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: ["hr-leave-balances", queryParams],
        queryFn: () => fetchHRLeaveBalances(queryParams),
        enabled: open,
    });

    const manualEditMutation = useMutation({
        mutationFn: manualEditHRLeaveBalance,
        onSuccess: () => {
            toast.success("Leave balance updated successfully.");
            setEditingRow(null);
            queryClient.invalidateQueries({ queryKey: ["hr-leave-balances"] });
            queryClient.invalidateQueries({ queryKey: ["hr-leave-popup"] });
        },
        onError: (err) => {
            toast.error(err?.message || "Failed to update leave balance.");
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

    const handleOpenEdit = (row) => {
        setEditingRow(row);
        setEditPlOpening(String(row.yearly_pl_opening_balance ?? row.pl_opening_balance ?? 0));
        setEditPlAdj("");
        setEditClAdj("");
        setEditReason("");
    };

    const handleManualEditSubmit = (e) => {
        e.preventDefault();
        if (!editingRow) return;

        const plOpeningNum = Number(editPlOpening);
        if (Number.isNaN(plOpeningNum) || plOpeningNum < 0) {
            toast.error("PL Opening balance must be 0 or greater.");
            return;
        }
        const plAdjNum = editPlAdj === "" ? 0 : Number(editPlAdj);
        if (Number.isNaN(plAdjNum)) {
            toast.error("Please enter a valid PL adjustment.");
            return;
        }
        const clAdjNum = editClAdj === "" ? 0 : Number(editClAdj);
        if (Number.isNaN(clAdjNum)) {
            toast.error("Please enter a valid CL adjustment.");
            return;
        }

        const baseOpening = editingRow.yearly_pl_opening_balance ?? editingRow.pl_opening_balance ?? 0;
        if (
            roundLeave(plOpeningNum) === roundLeave(baseOpening) &&
            plAdjNum === 0 &&
            clAdjNum === 0
        ) {
            setEditingRow(null);
            return;
        }

        manualEditMutation.mutate({
            employee_id: editingRow.employee_id,
            calendar_year: year,
            pl_opening_balance: plOpeningNum,
            pl_adjustment_days: plAdjNum,
            ccl_adjustment_days: clAdjNum,
            reason: editReason.trim() || undefined,
        });
    };

    const previewPlRemaining = useMemo(() => {
        if (!editingRow) return 0;
        const baseOpening = editingRow.yearly_pl_opening_balance ?? editingRow.pl_opening_balance ?? 0;
        const openingDelta = (Number(editPlOpening) || 0) - baseOpening;
        const plAdj = Number(editPlAdj) || 0;
        return roundLeave((editingRow.pl_remaining || 0) + openingDelta + plAdj);
    }, [editingRow, editPlOpening, editPlAdj]);

    const previewClRemaining = useMemo(() => {
        if (!editingRow) return 0;
        const clAdj = Number(editClAdj) || 0;
        return roundLeave((editingRow.ccl_remaining || 0) + clAdj);
    }, [editingRow, editClAdj]);

    const employees = data?.employees || [];

    return (
        <>
        <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
            <DialogContent className="max-w-7xl w-[96vw] max-h-[92vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="pl-6 pr-14 py-4 border-b border-border bg-muted/30 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <div>
                                <DialogTitle className="text-base font-bold flex items-center gap-2">
                                    <CalendarDays className="h-5 w-5 text-blue-600" />
                                    Employee Leave Balance Summary
                                </DialogTitle>
                                <DialogDescription className="text-xs">
                                    Paid Leave (1.5/month on 20+ days, carry forward) & Casual Leave (1 per 52 days, max 7/year, expires 31 Dec)
                                </DialogDescription>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={mode === "month" ? "default" : "ghost"}
                                    onClick={() => setMode("month")}
                                    className="h-7 px-3 text-xs"
                                >
                                    Month-wise
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={mode === "year" ? "default" : "ghost"}
                                    onClick={() => setMode("year")}
                                    className="h-7 px-3 text-xs"
                                >
                                    Year-wise
                                </Button>
                            </div>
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
                    </div>
                </DialogHeader>

                <div className="flex-1 flex flex-col overflow-hidden p-4 space-y-3">
                        {/* Filters */}
                        <div className={`grid grid-cols-1 sm:grid-cols-2 ${mode === "month" ? "md:grid-cols-6" : "md:grid-cols-5"} gap-2.5 bg-muted/20 p-3 rounded-lg border border-border text-xs`}>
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
                                    {locations.map((loc) => {
                                        const val = typeof loc === "string" ? loc : loc.name || loc.label || "";
                                        const key = typeof loc === "string" ? loc : loc.id || val;
                                        return (
                                            <option key={key} value={val}>
                                                {val}
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>
                            {mode === "month" && (
                                <div>
                                    <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                        Month
                                    </label>
                                    <select
                                        value={month}
                                        onChange={(e) => setMonth(Number(e.target.value))}
                                        className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                                    >
                                        {MONTH_OPTIONS.map((m) => (
                                            <option key={m.value} value={m.value}>
                                                {m.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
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
                                            {mode === "month" ? "PL Current Month" : "PL Current Year"}
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Used
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-100/80 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200">
                                            PL Remaining
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30">
                                            {mode === "month" ? "CL Current Month" : "CL Current Year"}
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
                                                <td className="p-2.5 text-right tabular-nums">
                                                    {roundLeave((row.pl_earned || 0) + (row.pl_adjustments || 0))}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-blue-700 dark:text-blue-300 bg-blue-50/40 dark:bg-blue-950/20">
                                                    {row.pl_remaining}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">
                                                    {roundLeave((row.ccl_earned || 0) + (row.ccl_adjustments || 0))}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.ccl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-teal-700 dark:text-teal-300 bg-teal-50/40 dark:bg-teal-950/20">
                                                    {row.ccl_remaining}
                                                </td>
                                                <td className="p-2.5 text-center">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleOpenEdit(row)}
                                                        className="h-7 px-2.5 text-[11px]"
                                                    >
                                                        <Pencil className="h-3 w-3 mr-1" /> Edit
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                <DialogFooter className="px-6 py-3 border-t border-border bg-muted/20 shrink-0">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        {/* Manual Leave Balance Edit Dialog */}
        <Dialog open={Boolean(editingRow)} onOpenChange={(val) => !val && setEditingRow(null)}>
            <DialogContent className="max-w-lg w-[94vw]">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold flex items-center gap-2">
                        <Pencil className="h-4 w-4 text-blue-600" />
                        Edit Leave Balance ({year})
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        {editingRow
                            ? `${editingRow.employee_name} (${editingRow.employee_code})`
                            : ""}
                    </DialogDescription>
                </DialogHeader>

                {editingRow && (
                    <form onSubmit={handleManualEditSubmit} className="space-y-4 text-xs">
                        {/* Previous Year PL Opening Balance */}
                        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
                                    PL Opening Balance (Prev. Year Carry Forward)
                                </label>
                                <Badge variant="outline" className="text-[10px] bg-background">
                                    Current: {editingRow.yearly_pl_opening_balance ?? editingRow.pl_opening_balance}
                                </Badge>
                            </div>
                            <Input
                                type="number"
                                step="0.5"
                                min="0"
                                value={editPlOpening}
                                onChange={(e) => setEditPlOpening(e.target.value)}
                                className="h-8 text-xs bg-background"
                                placeholder="e.g. 5"
                            />
                            <p className="text-[10px] text-muted-foreground">
                                Set previous year&apos;s remaining Paid Leave (PL) to carry forward into {year}.
                            </p>
                        </div>

                        {/* Manual PL & CL Adjustments */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="rounded-lg border border-border p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold">PL Adjustment (+/-)</label>
                                    <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                        New Rem: {previewPlRemaining}
                                    </span>
                                </div>
                                <Input
                                    type="number"
                                    step="0.5"
                                    value={editPlAdj}
                                    onChange={(e) => setEditPlAdj(e.target.value)}
                                    className="h-8 text-xs"
                                    placeholder="0 (e.g. 1.5 or -1)"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                    Current Year: {roundLeave((editingRow.pl_earned || 0) + (editingRow.pl_adjustments || 0))} • Used: {editingRow.pl_used}
                                </p>
                            </div>

                            <div className="rounded-lg border border-border p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold">CL Adjustment (+/-)</label>
                                    <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                                        New Rem: {previewClRemaining}
                                    </span>
                                </div>
                                <Input
                                    type="number"
                                    step="0.5"
                                    value={editClAdj}
                                    onChange={(e) => setEditClAdj(e.target.value)}
                                    className="h-8 text-xs"
                                    placeholder="0 (e.g. 1 or -1)"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                    Current Year: {roundLeave((editingRow.ccl_earned || 0) + (editingRow.ccl_adjustments || 0))} • Used: {editingRow.ccl_used}
                                </p>
                            </div>
                        </div>

                        <div>
                            <label className="text-[11px] font-bold block mb-1">
                                Remarks / Reason (Optional)
                            </label>
                            <Input
                                value={editReason}
                                onChange={(e) => setEditReason(e.target.value)}
                                className="h-8 text-xs"
                                placeholder="e.g. Previous year 2026 PL carry forward added"
                            />
                        </div>

                        <DialogFooter className="pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingRow(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={manualEditMutation.isPending}
                            >
                                {manualEditMutation.isPending ? "Saving..." : "Save Changes"}
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
        </>
    );
}
