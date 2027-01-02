import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
    Users,
    CheckSquare,
    Sun,
    Download,
    Search,
    Calendar,
    FilterX,
    CheckCircle2,
} from "lucide-react";
import {
    fetchHRPerformanceSelection,
    updateHRPerformanceSelection,
    fetchHRAttendancePerformance,
    exportHRAttendancePerformance,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

const formatSundayDate = (isoDate) => {
    if (!isoDate) return "";
    const [y, m, d] = isoDate.split("-");
    const monthShort = MONTH_NAMES[Number(m) - 1]?.slice(0, 3) || m;
    return `${d} ${monthShort}`;
};

export function EmployeeSelectionDialog({ open, onOpenChange }) {
    const queryClient = useQueryClient();
    const [search, setSearch] = useState("");
    const [draftSelected, setDraftSelected] = useState(() => new Set());

    const { data: selectionData, isLoading } = useQuery({
        queryKey: ["hr-performance-selection"],
        queryFn: fetchHRPerformanceSelection,
        enabled: open,
    });

    const allEmployees = useMemo(
        () => (Array.isArray(selectionData?.employees) ? selectionData.employees : []),
        [selectionData]
    );

    useEffect(() => {
        if (open && selectionData) {
            setDraftSelected(new Set(selectionData.selected_ids || []));
            setSearch("");
        }
    }, [open, selectionData]);

    const filteredEmployees = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return allEmployees;
        return allEmployees.filter((e) => {
            const hay = `${e.name || ""} ${e.employee_code || ""} ${e.designation || ""} ${e.location || ""}`.toLowerCase();
            return hay.includes(q);
        });
    }, [allEmployees, search]);

    const saveMutation = useMutation({
        mutationFn: (ids) => updateHRPerformanceSelection(ids),
        onSuccess: (res) => {
            toast.success(`Selection saved (${res.selected_count ?? draftSelected.size} employee${(res.selected_count ?? draftSelected.size) === 1 ? "" : "s"} tracked)`);
            queryClient.invalidateQueries({ queryKey: ["hr-performance-selection"] });
            queryClient.invalidateQueries({ queryKey: ["hr-attendance-performance"] });
            onOpenChange(false);
        },
        onError: (err) => {
            toast.error(err.message || "Failed to save employee selection");
        },
    });

    const toggleEmployee = (empId) => {
        setDraftSelected((prev) => {
            const next = new Set(prev);
            if (next.has(empId)) next.delete(empId);
            else next.add(empId);
            return next;
        });
    };

    const handleSelectAllVisible = () => {
        setDraftSelected((prev) => {
            const next = new Set(prev);
            filteredEmployees.forEach((e) => next.add(e.id));
            return next;
        });
    };

    const handleDeselectAllVisible = () => {
        setDraftSelected((prev) => {
            const next = new Set(prev);
            filteredEmployees.forEach((e) => next.delete(e.id));
            return next;
        });
    };

    const handleClearAll = () => {
        setDraftSelected(new Set());
    };

    const allVisibleSelected =
        filteredEmployees.length > 0 && filteredEmployees.every((e) => draftSelected.has(e.id));

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base font-bold">
                        <CheckSquare className="h-5 w-5 text-primary" />
                        Select Employees for Performance &amp; Off-Day Working
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        Choose which employees to track in the Performance &amp; Off-Day Working Report. Your selection stays saved across sessions. Newly added employees are not selected automatically.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    {/* Search & Bulk Actions */}
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
                        <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search by name, code, designation or location..."
                                className="pl-8 h-8.5 text-xs"
                                autoFocus
                            />
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs"
                                onClick={allVisibleSelected ? handleDeselectAllVisible : handleSelectAllVisible}
                                disabled={filteredEmployees.length === 0}
                            >
                                {allVisibleSelected ? "Uncheck Visible" : "Check Visible"}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                onClick={handleClearAll}
                                disabled={draftSelected.size === 0}
                            >
                                Clear All
                            </Button>
                        </div>
                    </div>

                    {/* Employee Checkbox List */}
                    <div className="max-h-[340px] overflow-y-auto rounded-lg border border-border divide-y divide-border/60 bg-background">
                        {isLoading ? (
                            <div className="p-8 text-center text-xs text-muted-foreground">
                                Loading employees...
                            </div>
                        ) : filteredEmployees.length === 0 ? (
                            <div className="p-8 text-center text-xs text-muted-foreground">
                                No employees found matching "{search}".
                            </div>
                        ) : (
                            filteredEmployees.map((emp) => {
                                const isChecked = draftSelected.has(emp.id);
                                return (
                                    <label
                                        key={emp.id}
                                        className={cn(
                                            "flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer transition-colors text-xs",
                                            isChecked
                                                ? "bg-primary/5 hover:bg-primary/10"
                                                : "hover:bg-muted/50"
                                        )}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={() => toggleEmployee(emp.id)}
                                                className="h-4 w-4 rounded border-slate-300 text-primary accent-primary cursor-pointer shrink-0"
                                            />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-semibold text-foreground truncate">
                                                        {emp.name}
                                                    </span>
                                                    <span className="font-mono text-[11px] font-bold text-[#183260] dark:text-cyan-400 bg-muted px-1.5 py-0.5 rounded">
                                                        {emp.employee_code}
                                                    </span>
                                                    {!emp.is_active && (
                                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                                                            Inactive
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                                                    {[emp.designation, emp.location].filter(Boolean).join(" • ") || "—"}
                                                </div>
                                            </div>
                                        </div>

                                        <span
                                            className={cn(
                                                "text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0",
                                                isChecked
                                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                                    : "bg-muted text-muted-foreground"
                                            )}
                                        >
                                            {isChecked ? "Tracked" : "Not Tracked"}
                                        </span>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </div>

                <DialogFooter className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t">
                    <span className="text-xs text-muted-foreground">
                        <b className="text-foreground">{draftSelected.size}</b> of {allEmployees.length} employees selected
                    </span>
                    <div className="flex items-center gap-2 justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                            disabled={saveMutation.isPending}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => saveMutation.mutate(Array.from(draftSelected))}
                            disabled={saveMutation.isPending || isLoading}
                            className="font-semibold"
                        >
                            {saveMutation.isPending ? "Saving..." : `Save Selection (${draftSelected.size})`}
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function HRAttendancePerformance({
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    onOpenSelectEmployees,
}) {
    const [selectedEmployeeId, setSelectedEmployeeId] = useState("all");
    const [sundayWorkingOnly, setSundayWorkingOnly] = useState(false);
    const [fullAttendanceOnly, setFullAttendanceOnly] = useState(false);
    const [exporting, setExporting] = useState(false);

    const queryParams = useMemo(
        () => ({
            month: selectedMonth,
            year: selectedYear,
            employee_id: selectedEmployeeId === "all" ? undefined : Number(selectedEmployeeId),
            sunday_working_only: sundayWorkingOnly ? "true" : undefined,
            full_attendance_only: fullAttendanceOnly ? "true" : undefined,
        }),
        [selectedMonth, selectedYear, selectedEmployeeId, sundayWorkingOnly, fullAttendanceOnly]
    );

    const { data: report, isLoading } = useQuery({
        queryKey: ["hr-attendance-performance", queryParams],
        queryFn: () => fetchHRAttendancePerformance(queryParams),
    });

    const selectedEmployeesMeta = useMemo(
        () => (Array.isArray(report?.selected_employees) ? report.selected_employees : []),
        [report]
    );
    const rows = useMemo(
        () => (Array.isArray(report?.employees) ? report.employees : []),
        [report]
    );
    const summary = report?.summary || {};
    const selectedCount = report?.selected_count ?? 0;

    // Reset employee filter if the previously filtered employee was deselected
    useEffect(() => {
        if (
            selectedEmployeeId !== "all" &&
            selectedEmployeesMeta.length > 0 &&
            !selectedEmployeesMeta.some((e) => String(e.employee_id) === String(selectedEmployeeId))
        ) {
            setSelectedEmployeeId("all");
        }
    }, [selectedEmployeesMeta, selectedEmployeeId]);

    const hasActiveFilters =
        selectedEmployeeId !== "all" || sundayWorkingOnly || fullAttendanceOnly;

    const handleClearFilters = () => {
        setSelectedEmployeeId("all");
        setSundayWorkingOnly(false);
        setFullAttendanceOnly(false);
    };

    const handleExportExcel = async () => {
        if (!rows.length) {
            toast.error("No selected employee performance data to export");
            return;
        }
        setExporting(true);
        const tid = toast.loading("Preparing Excel report...");
        try {
            await exportHRAttendancePerformance(
                queryParams,
                MONTH_NAMES[selectedMonth - 1]
            );
            toast.success("Performance & Off-Day Working report exported!", { id: tid });
        } catch (err) {
            toast.error(err.message || "Excel export failed", { id: tid });
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="space-y-4">
            {/* Top Header & Actions */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3.5">
                <div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">
                            Attendance Performance &amp; Off-Day Working
                        </h1>
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-xs font-bold">
                            <Users className="h-3 w-3" />
                            {selectedCount} Selected
                        </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Monthly performance &amp; off-day working summary for {MONTH_NAMES[selectedMonth - 1]} {selectedYear} — automatically fetched from Attendance Calendar
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={onOpenSelectEmployees}
                        className="text-xs font-semibold"
                    >
                        <CheckSquare className="mr-1.5 h-3.5 w-3.5" />
                        Select Employees ({selectedCount})
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleExportExcel}
                        disabled={exporting || rows.length === 0}
                        className="text-xs border-emerald-500/60 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                    >
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        {exporting ? "Exporting..." : "Export Excel"}
                    </Button>
                </div>
            </div>

            {/* Filters Bar */}
            <div className="bg-card p-3 rounded-xl border border-border shadow-xs space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
                    <div>
                        <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                            Month
                        </label>
                        <select
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(Number(e.target.value))}
                            className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground font-medium focus:ring-1 focus:ring-primary"
                        >
                            {MONTH_NAMES.map((name, idx) => (
                                <option key={name} value={idx + 1}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                            Year
                        </label>
                        <select
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                            className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground font-medium focus:ring-1 focus:ring-primary"
                        >
                            {Array.from({ length: Math.max(2026, new Date().getFullYear()) - 2026 + 1 }, (_, i) => 2026 + i).map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                            Selected Employee
                        </label>
                        <select
                            value={selectedEmployeeId}
                            onChange={(e) => setSelectedEmployeeId(e.target.value)}
                            disabled={selectedEmployeesMeta.length === 0}
                            className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground font-medium focus:ring-1 focus:ring-primary disabled:opacity-50"
                        >
                            <option value="all">
                                All Selected Employees ({selectedEmployeesMeta.length})
                            </option>
                            {selectedEmployeesMeta.map((emp) => (
                                <option key={emp.employee_id} value={String(emp.employee_id)}>
                                    {emp.name} ({emp.employee_code})
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-2 flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setSundayWorkingOnly((v) => !v)}
                            className={cn(
                                "inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-xs font-semibold transition-colors",
                                sundayWorkingOnly
                                    ? "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200"
                                    : "border-input bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                            )}
                        >
                            <Sun className="h-3.5 w-3.5" />
                            Off-Day Working Only
                        </button>

                        <button
                            type="button"
                            onClick={() => setFullAttendanceOnly((v) => !v)}
                            className={cn(
                                "inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-xs font-semibold transition-colors",
                                fullAttendanceOnly
                                    ? "border-emerald-500 bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                                    : "border-input bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                            )}
                        >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Full Attendance (100%)
                        </button>

                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleClearFilters}
                                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                            >
                                <FilterX className="mr-1 h-3.5 w-3.5" />
                                Clear
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Empty State when no employees selected */}
            {!isLoading && selectedCount === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center space-y-3">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
                        <Users className="h-6 w-6" />
                    </div>
                    <div className="space-y-1 max-w-md mx-auto">
                        <h3 className="text-base font-bold text-foreground">
                            No Employees Selected for Tracking
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            Click <b>Select Employees</b> to choose which employees should appear in your Attendance Performance &amp; Off-Day Working Report. Your selection stays saved automatically.
                        </p>
                    </div>
                    <Button type="button" onClick={onOpenSelectEmployees} size="sm" className="font-semibold">
                        <CheckSquare className="mr-1.5 h-4 w-4" />
                        Select Employees
                    </Button>
                </div>
            ) : (
                /* Employee-wise Performance Report Table */
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                        <div className="overflow-auto max-h-[calc(100vh-310px)]">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead className="sticky top-0 z-20">
                                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[10px] font-bold uppercase tracking-wider border-b border-slate-300 dark:border-slate-700 shadow-[0_2px_4px_-1px_rgba(0,0,0,0.08)]">
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 pl-4 w-14 text-center">S.No.</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3">Employee Name</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3">Employee Code</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center">Total Present</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center">Off-Day Working</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center">Absent</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center">Half Day</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center">Leaves</th>
                                        <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-3 text-center pr-4">Attendance Percentage</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {isLoading ? (
                                        <tr>
                                            <td colSpan={9} className="p-8 text-center text-muted-foreground">
                                                <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                                <p className="mt-2 text-xs">Calculating performance &amp; off-day working...</p>
                                            </td>
                                        </tr>
                                    ) : rows.length === 0 ? (
                                        <tr>
                                            <td colSpan={9} className="p-8 text-center text-muted-foreground">
                                                <Calendar className="mx-auto h-8 w-8 text-muted-foreground/40" />
                                                <p className="mt-2 text-sm font-semibold text-foreground">
                                                    No matching employees found
                                                </p>
                                                <p className="text-xs text-muted-foreground mt-0.5">
                                                    Try clearing the active filters to view all {selectedCount} selected employee(s).
                                                </p>
                                            </td>
                                        </tr>
                                    ) : (
                                        rows.map((emp, idx) => {
                                            const pct = emp.attendance_percentage ?? 0;
                                            const pctColor =
                                                pct === 100
                                                    ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                                                    : pct >= 85
                                                    ? "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950 dark:text-blue-300"
                                                    : pct >= 70
                                                    ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                                                    : "bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300";
                                            const barColor =
                                                pct === 100
                                                    ? "bg-emerald-500"
                                                    : pct >= 85
                                                    ? "bg-blue-500"
                                                    : pct >= 70
                                                    ? "bg-amber-500"
                                                    : "bg-red-500";

                                            return (
                                                <tr key={emp.employee_id} className="hover:bg-muted/30 transition-colors">
                                                    <td className="p-3 pl-4 text-center font-medium text-muted-foreground">
                                                        {idx + 1}
                                                    </td>
                                                    <td className="p-3">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-semibold text-foreground">
                                                                {emp.name}
                                                            </span>
                                                            {!emp.is_active && (
                                                                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                                                                    Inactive
                                                                </span>
                                                            )}
                                                        </div>
                                                        {(emp.designation || emp.location) && (
                                                            <div className="text-[11px] text-muted-foreground mt-0.5">
                                                                {[emp.designation, emp.location].filter(Boolean).join(" • ")}
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="p-3 font-mono text-[11px] font-bold text-[#183260] dark:text-cyan-400">
                                                        {emp.employee_code}
                                                    </td>

                                                    <td className="p-3 text-center">
                                                        {(() => {
                                                            const parts = [
                                                                emp.present_only > 0 ? `${emp.present_only} P` : null,
                                                                emp.travel_days > 0 ? `${emp.travel_days} TR` : null,
                                                                emp.paid_leaves > 0 ? `${emp.paid_leaves} PL` : null,
                                                                emp.compensatory_leaves > 0 ? `${emp.compensatory_leaves} CL` : null,
                                                                emp.half_days_no_deduction > 0 ? `${emp.half_days_no_deduction} HD` : null,
                                                                emp.half_days_deducted > 0 ? `${emp.half_days_deducted * 0.5} H` : null,
                                                                emp.weekly_off > 0 ? `${emp.weekly_off} WO` : null,
                                                                emp.holidays > 0 ? `${emp.holidays} HOL` : null,
                                                            ].filter(Boolean);
                                                            const breakdown = parts.join(" + ") || "0";
                                                            return (
                                                                <>
                                                                    <span
                                                                        className="inline-flex items-center justify-center min-w-[2.2rem] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold"
                                                                        title={`Paid / Present Days: ${breakdown}`}
                                                                    >
                                                                        {emp.total_present}
                                                                    </span>
                                                                    {parts.length > 0 && (
                                                                        <div className="text-[10px] text-muted-foreground mt-0.5 whitespace-nowrap">
                                                                            {breakdown}
                                                                        </div>
                                                                    )}
                                                                </>
                                                            );
                                                        })()}
                                                    </td>

                                                    <td className="p-3 text-center">
                                                        <div className="inline-flex flex-col items-center">
                                                            <span
                                                                className={cn(
                                                                    "inline-flex items-center gap-1 min-w-[2.2rem] justify-center px-2 py-0.5 rounded-md font-bold",
                                                                    emp.sunday_working > 0
                                                                        ? "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800"
                                                                        : "bg-muted/50 text-muted-foreground"
                                                                )}
                                                                title={
                                                                    emp.sunday_working > 0
                                                                        ? `Off-Day Working: ${emp.sunday_working} (WO: ${emp.weekly_off ?? 0}/${emp.expected_wo ?? 0})`
                                                                        : "No Off-Day Working"
                                                                }
                                                            >
                                                                {emp.sunday_working > 0 && <Sun className="h-3 w-3 text-amber-600" />}
                                                                {emp.sunday_working}
                                                            </span>
                                                            {emp.sunday_working_dates?.length > 0 && (
                                                                <span className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                                                                    {emp.sunday_working_dates.map(formatSundayDate).join(", ")}
                                                                </span>
                                                            )}
                                                            {emp.wo_shortfall_days > 0 && (
                                                                <span className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                                                                    WO: {emp.weekly_off}/{emp.expected_wo}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td className="p-3 text-center">
                                                        <span
                                                            className={cn(
                                                                "inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-md font-bold",
                                                                emp.absent > 0
                                                                    ? "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                                                                    : "text-muted-foreground"
                                                            )}
                                                        >
                                                            {emp.absent}
                                                        </span>
                                                    </td>

                                                    <td className="p-3 text-center">
                                                        <span
                                                            className={cn(
                                                                "inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-md font-bold",
                                                                emp.half_days > 0
                                                                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                                                    : "text-muted-foreground"
                                                            )}
                                                            title={`Half Day (0.5 Ded): ${emp.half_days_deducted} | Half Day (No Ded): ${emp.half_days_no_deduction}`}
                                                        >
                                                            {emp.half_days}
                                                        </span>
                                                    </td>

                                                    <td className="p-3 text-center">
                                                        <div className="inline-flex flex-col items-center">
                                                            <span
                                                                className={cn(
                                                                    "inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-md font-bold",
                                                                    emp.leaves > 0
                                                                        ? "bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                                                                        : "text-muted-foreground"
                                                                )}
                                                            >
                                                                {emp.leaves}
                                                            </span>
                                                            {emp.leaves > 0 && (
                                                                <span className="text-[10px] text-muted-foreground mt-0.5">
                                                                    {emp.paid_leaves} PL · {emp.unpaid_leaves} UL
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td className="p-3 pr-4">
                                                        <div className="flex flex-col items-center gap-1 min-w-[110px]">
                                                            <div className="flex items-center gap-1.5">
                                                                <span
                                                                    className={cn(
                                                                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border",
                                                                        pctColor
                                                                    )}
                                                                    title={`${emp.effective_present ?? emp.work_present ?? emp.total_present} / ${emp.working_days ?? 0} working days`}
                                                                >
                                                                    {emp.is_full_attendance && (
                                                                        <CheckCircle2 className="h-3 w-3" />
                                                                    )}
                                                                    {pct}%
                                                                </span>
                                                            </div>
                                                            <div className="w-24 h-1.5 rounded-full bg-muted overflow-hidden">
                                                                <div
                                                                    className={cn("h-full rounded-full transition-all", barColor)}
                                                                    style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                {rows.length > 0 && (
                                    <tfoot className="sticky bottom-0 z-20">
                                        <tr className="bg-slate-100 dark:bg-slate-800 border-t-2 border-border font-bold text-xs shadow-[0_-2px_4px_-1px_rgba(0,0,0,0.06)]">
                                            <td className="p-3 pl-4" colSpan={3}>
                                                Total ({rows.length} Selected Employee{rows.length === 1 ? "" : "s"})
                                                <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                                                    (WO: {summary.weekly_off ?? 0} · HOL: {summary.holidays ?? 0})
                                                </span>
                                            </td>
                                            <td className="p-3 text-center text-emerald-700 dark:text-emerald-300">
                                                {summary.total_present_days ?? 0}
                                            </td>
                                            <td className="p-3 text-center text-amber-700 dark:text-amber-300">
                                                {summary.sunday_working_days ?? 0}
                                            </td>
                                            <td className="p-3 text-center text-red-700 dark:text-red-300">
                                                {summary.absent_days ?? 0}
                                            </td>
                                            <td className="p-3 text-center text-orange-700 dark:text-orange-300">
                                                {summary.half_days ?? 0}
                                            </td>
                                            <td className="p-3 text-center text-blue-700 dark:text-blue-300">
                                                {summary.total_leaves ?? 0}
                                            </td>
                                            <td className="p-3 pr-4 text-center text-indigo-700 dark:text-indigo-300">
                                                {summary.attendance_percentage ?? 0}% Avg
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>

                        <div className="border-t border-border bg-muted/30 p-3 text-[11px] text-muted-foreground flex flex-col sm:flex-row justify-between items-center gap-2">
                            <span>
                                Attendance data is synced automatically from the Attendance Calendar. Off-Day Working counts Sundays worked (P, TR, HD, H) and Weekly Off (WO) shortfall vs standard month WOs.
                            </span>
                            <span>
                                Attendance % = (Present + Travel + 0.5 × Half Day) / Expected Working Days (excl. WO & Holiday)
                            </span>
                        </div>
                    </div>
            )}
        </div>
    );
}
