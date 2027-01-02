import { useState, useMemo, useRef, useCallback } from "react";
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
    Banknote,
    History,
} from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRLeaveBalances,
    exportHRLeaveBalancesExcel,
    manualEditHRLeaveBalance,
    encashHRPaidLeave,
    fetchHREncashmentHistory,
} from "@/lib/api";

const YEAR_OPTIONS = Array.from({ length: Math.max(2026, new Date().getFullYear()) - 2026 + 1 }, (_, i) => 2026 + i);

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

const DEFAULT_HISTORY_COL_WIDTHS = {
    date: 105,
    employee: 150,
    code: 90,
    days: 70,
    rate: 110,
    amount: 115,
    balance_after: 110,
    remarks: 300,
    created_by: 110,
};

const HISTORY_COLUMNS = [
    { key: "date", label: "Date", align: "left" },
    { key: "employee", label: "Employee", align: "left" },
    { key: "code", label: "Code", align: "left" },
    { key: "days", label: "Days", align: "right" },
    { key: "rate", label: "Rate (₹/day)", align: "right" },
    { key: "amount", label: "Amount (₹)", align: "right" },
    { key: "balance_after", label: "Balance After", align: "right" },
    { key: "remarks", label: "Remarks / Basis", align: "left" },
    { key: "created_by", label: "Done By", align: "left" },
];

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
    const [editPlWdAdj, setEditPlWdAdj] = useState("");
    const [editClWdAdj, setEditClWdAdj] = useState("");
    const [editReason, setEditReason] = useState("");

    // PL Encashment dialog state
    const [encashingRow, setEncashingRow] = useState(null);
    const [encashDays, setEncashDays] = useState("");
    const [encashBasis, setEncashBasis] = useState("30"); // "30" | "26" | "custom"
    const [encashCustomRate, setEncashCustomRate] = useState("");
    const [encashDate, setEncashDate] = useState("");
    const [encashReason, setEncashReason] = useState("");

    // Encashment History dialog state
    const [historyOpen, setHistoryOpen] = useState(false);
    const [historyEmployee, setHistoryEmployee] = useState(null); // null = all employees
    const [historyColWidths, setHistoryColWidths] = useState(DEFAULT_HISTORY_COL_WIDTHS);
    const resizingRef = useRef(null);

    const startHistoryResize = useCallback((colKey, e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startWidth = historyColWidths[colKey] || 110;
        resizingRef.current = { colKey, startX, startWidth };

        const onMouseMove = (moveEvent) => {
            if (!resizingRef.current) return;
            const delta = moveEvent.clientX - resizingRef.current.startX;
            const nextWidth = Math.max(60, Math.min(700, resizingRef.current.startWidth + delta));
            setHistoryColWidths((prev) => ({
                ...prev,
                [resizingRef.current.colKey]: nextWidth,
            }));
        };

        const onMouseUp = () => {
            resizingRef.current = null;
            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        };

        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
    }, [historyColWidths]);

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

    const historyQueryParams = useMemo(
        () => ({
            year,
            employee_id: historyEmployee?.employee_id || undefined,
        }),
        [year, historyEmployee]
    );

    const { data: historyData, isLoading: historyLoading } = useQuery({
        queryKey: ["hr-encashment-history", historyQueryParams],
        queryFn: () => fetchHREncashmentHistory(historyQueryParams),
        enabled: historyOpen,
    });

    const manualEditMutation = useMutation({
        mutationFn: manualEditHRLeaveBalance,
        onSuccess: () => {
            toast.success("Leave balance updated successfully.");
            setEditingRow(null);
            queryClient.invalidateQueries({ queryKey: ["hr-leave-balances"] });
            queryClient.invalidateQueries({ queryKey: ["hr-leave-popup"] });
            queryClient.invalidateQueries({ queryKey: ["hr-encashment-history"] });
        },
        onError: (err) => {
            toast.error(err?.message || "Failed to update leave balance.");
        },
    });

    const encashMutation = useMutation({
        mutationFn: encashHRPaidLeave,
        onSuccess: (res) => {
            const amt = Number(res?.encashment_amount || 0).toLocaleString("en-IN", {
                maximumFractionDigits: 2,
            });
            toast.success(
                `Encashed ${res?.encashed_days} PL day(s) = ₹${amt}. Remaining PL: ${res?.pl_remaining}`
            );
            setEncashingRow(null);
            queryClient.invalidateQueries({ queryKey: ["hr-leave-balances"] });
            queryClient.invalidateQueries({ queryKey: ["hr-leave-popup"] });
            queryClient.invalidateQueries({ queryKey: ["hr-encashment-history"] });
        },
        onError: (err) => {
            toast.error(err?.message || "Failed to encash Paid Leave.");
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
        setEditPlWdAdj("");
        setEditClWdAdj("");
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
        const plWdAdjNum = editPlWdAdj === "" ? 0 : Number(editPlWdAdj);
        if (Number.isNaN(plWdAdjNum)) {
            toast.error("Please enter a valid PL working-days adjustment.");
            return;
        }
        const clWdAdjNum = editClWdAdj === "" ? 0 : Number(editClWdAdj);
        if (Number.isNaN(clWdAdjNum)) {
            toast.error("Please enter a valid CL working-days adjustment.");
            return;
        }

        const baseOpening = editingRow.yearly_pl_opening_balance ?? editingRow.pl_opening_balance ?? 0;
        if (
            roundLeave(plOpeningNum) === roundLeave(baseOpening) &&
            plAdjNum === 0 &&
            clAdjNum === 0 &&
            plWdAdjNum === 0 &&
            clWdAdjNum === 0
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
            pl_working_days_adjustment: plWdAdjNum,
            ccl_working_days_adjustment: clWdAdjNum,
            reason: editReason.trim() || undefined,
        });
    };

    const handleOpenEncash = (row) => {
        setEncashingRow(row);
        setEncashDays("");
        setEncashBasis("30");
        setEncashCustomRate("");
        const todayStr = new Date().toISOString().slice(0, 10);
        const defaultDate = Number(todayStr.slice(0, 4)) === year ? todayStr : `${year}-12-31`;
        setEncashDate(defaultDate);
        setEncashReason("");
    };

    const handleEncashSubmit = (e) => {
        e.preventDefault();
        if (!encashingRow) return;

        const daysNum = Number(encashDays);
        const availablePl = Number(encashingRow.yearly_pl_remaining ?? encashingRow.pl_remaining ?? 0);
        if (Number.isNaN(daysNum) || daysNum <= 0) {
            toast.error("Please enter valid PL days to encash (greater than 0).");
            return;
        }
        if (daysNum > availablePl) {
            toast.error(`Cannot encash ${daysNum} days. Available PL balance is ${availablePl}.`);
            return;
        }

        const payload = {
            employee_id: encashingRow.employee_id,
            calendar_year: year,
            days: daysNum,
            divisor: encashBasis === "26" ? 26 : 30,
            encash_date: encashDate || undefined,
            reason: encashReason.trim() || undefined,
        };

        if (encashBasis === "custom") {
            const customRateNum = Number(encashCustomRate);
            if (encashCustomRate === "" || Number.isNaN(customRateNum) || customRateNum < 0) {
                toast.error("Please enter a valid custom per-day rate.");
                return;
            }
            payload.daily_rate = customRateNum;
        }

        encashMutation.mutate(payload);
    };

    const encashPreview = useMemo(() => {
        if (!encashingRow) {
            return { salary: 0, available: 0, days: 0, perDayRate: 0, amount: 0, remaining: 0 };
        }
        const salary = Number(encashingRow.present_salary || 0);
        const available = Number(encashingRow.yearly_pl_remaining ?? encashingRow.pl_remaining ?? 0);
        const days = Math.max(0, Number(encashDays) || 0);
        let perDayRate = 0;
        if (encashBasis === "custom") {
            perDayRate = Math.max(0, Number(encashCustomRate) || 0);
        } else {
            const div = encashBasis === "26" ? 26 : 30;
            perDayRate = salary / div;
        }
        perDayRate = Math.round(perDayRate * 100) / 100;
        const amount = Math.round(days * perDayRate * 100) / 100;
        const remaining = roundLeave(available - days);
        return { salary, available, days, perDayRate, amount, remaining };
    }, [encashingRow, encashDays, encashBasis, encashCustomRate]);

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

    const formatDays = (val) => {
        const r = roundLeave(val);
        return Number.isInteger(r) ? String(r) : String(r);
    };

    const previewPlWorkingDays = useMemo(() => {
        if (!editingRow) return { total: 0, progress: "0/20", earned: 0 };
        const base = Number(editingRow.pl_eligible_days || 0);
        const delta = Number(editPlWdAdj) || 0;
        const total = Math.max(0, roundLeave(base + delta));
        const earned = Math.min(18, Math.floor(total / 10) * 0.5);
        const prog = earned >= 18 ? 0 : roundLeave(total % 20);
        return { total, progress: `${formatDays(prog)}/20`, earned };
    }, [editingRow, editPlWdAdj]);

    const previewClWorkingDays = useMemo(() => {
        if (!editingRow) return { total: 0, progress: "0/52", earned: 0 };
        const base = Number(editingRow.ccl_eligible_days || 0);
        const delta = Number(editClWdAdj) || 0;
        const total = Math.max(0, roundLeave(base + delta));
        const earned = Math.min(7, Math.floor(total / 26) * 0.5);
        const prog = earned >= 7 ? 0 : roundLeave(total % 52);
        return { total, progress: `${formatDays(prog)}/52`, earned };
    }, [editingRow, editClWdAdj]);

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
                                    Paid Leave (1 per 20 working days; 0.5 per 10 days, carry forward) & Casual Leave (1 per 52 working days; 0.5 per 26 days, max 7/year, expires 31 Dec)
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
                                onClick={() => {
                                    setHistoryEmployee(null);
                                    setHistoryOpen(true);
                                }}
                                className="h-8 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                            >
                                <History className="h-3.5 w-3.5 mr-1" />
                                Encash History
                            </Button>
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
                                        <th className="p-2.5 text-center font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Working Days
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Earned
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Opening
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            {mode === "month" ? "PL Current Month" : "PL Current Year"}
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30">
                                            PL Used
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200">
                                            PL Encashed
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-100/80 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200">
                                            PL Remaining
                                        </th>
                                        <th className="p-2.5 text-center font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30">
                                            CL Working Days
                                        </th>
                                        <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30">
                                            CL Earned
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
                                            <td colSpan={18} className="p-8 text-center text-muted-foreground">
                                                Calculating leave balances for {year}...
                                            </td>
                                        </tr>
                                    ) : employees.length === 0 ? (
                                        <tr>
                                            <td colSpan={18} className="p-8 text-center text-muted-foreground">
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
                                                <td
                                                    className="p-2.5 text-center whitespace-nowrap"
                                                    title={`Total eligible PL working days in ${year}: ${row.pl_eligible_days ?? 0}${row.pl_eligible_days_adjustment ? ` (Adj: ${row.pl_eligible_days_adjustment > 0 ? "+" : ""}${row.pl_eligible_days_adjustment})` : ""}`}
                                                >
                                                    <Badge
                                                        variant="outline"
                                                        className="font-mono text-[10px] px-1.5 py-0.5 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                                                    >
                                                        {row.pl_working_days_display || "0/20"}
                                                    </Badge>
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums text-blue-700 dark:text-blue-300 font-medium">
                                                    {roundLeave(row.pl_earned || 0)}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_opening_balance}</td>
                                                <td className="p-2.5 text-right tabular-nums">
                                                    {roundLeave((row.pl_earned || 0) + (row.pl_adjustments || 0))}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.pl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/30 dark:bg-emerald-950/15">
                                                    {roundLeave(row.pl_encashed || 0) > 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setHistoryEmployee(row);
                                                                setHistoryOpen(true);
                                                            }}
                                                            title="Click to view encashment history"
                                                            className="underline decoration-dotted underline-offset-2 hover:text-emerald-900 dark:hover:text-emerald-100 font-semibold"
                                                        >
                                                            {roundLeave(row.pl_encashed || 0)}
                                                        </button>
                                                    ) : (
                                                        0
                                                    )}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-blue-700 dark:text-blue-300 bg-blue-50/40 dark:bg-blue-950/20">
                                                    {row.pl_remaining}
                                                </td>
                                                <td
                                                    className="p-2.5 text-center whitespace-nowrap"
                                                    title={`Total eligible CL working days in ${year}: ${row.ccl_eligible_days ?? 0}${row.ccl_eligible_days_adjustment ? ` (Adj: ${row.ccl_eligible_days_adjustment > 0 ? "+" : ""}${row.ccl_eligible_days_adjustment})` : ""}`}
                                                >
                                                    <Badge
                                                        variant="outline"
                                                        className="font-mono text-[10px] px-1.5 py-0.5 bg-teal-50/70 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800"
                                                    >
                                                        {row.ccl_working_days_display || "0/52"}
                                                    </Badge>
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums text-teal-700 dark:text-teal-300 font-medium">
                                                    {roundLeave(row.ccl_earned || 0)}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">
                                                    {roundLeave((row.ccl_earned || 0) + (row.ccl_adjustments || 0))}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums">{row.ccl_used}</td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-teal-700 dark:text-teal-300 bg-teal-50/40 dark:bg-teal-950/20">
                                                    {row.ccl_remaining}
                                                </td>
                                                <td className="p-2.5 text-center whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1.5">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => handleOpenEdit(row)}
                                                            className="h-7 px-2.5 text-[11px]"
                                                        >
                                                            <Pencil className="h-3 w-3 mr-1" /> Edit
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => handleOpenEncash(row)}
                                                            disabled={Number(row.yearly_pl_remaining ?? row.pl_remaining ?? 0) <= 0}
                                                            title="Encash Paid Leave (convert PL days to cash payout)"
                                                            className="h-7 px-2 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                                        >
                                                            <Banknote className="h-3 w-3 mr-1" /> Encash
                                                        </Button>
                                                    </div>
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

                        {/* Manual PL & CL Working Days Adjustments */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/15 p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
                                        PL Working Days Adj (+/-)
                                    </label>
                                    <span className="text-[10px] font-mono font-semibold text-blue-700 dark:text-blue-300">
                                        {previewPlWorkingDays.progress} ({previewPlWorkingDays.earned} PL)
                                    </span>
                                </div>
                                <Input
                                    type="number"
                                    step="0.5"
                                    value={editPlWdAdj}
                                    onChange={(e) => setEditPlWdAdj(e.target.value)}
                                    className="h-8 text-xs bg-background"
                                    placeholder="0 (e.g. 2 or -1)"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                    Current: {editingRow.pl_working_days_display || "0/20"} • Total: {editingRow.pl_eligible_days ?? 0}d
                                </p>
                            </div>

                            <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/30 dark:bg-teal-950/15 p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold text-teal-900 dark:text-teal-200">
                                        CL Working Days Adj (+/-)
                                    </label>
                                    <span className="text-[10px] font-mono font-semibold text-teal-700 dark:text-teal-300">
                                        {previewClWorkingDays.progress} ({previewClWorkingDays.earned} CL)
                                    </span>
                                </div>
                                <Input
                                    type="number"
                                    step="0.5"
                                    value={editClWdAdj}
                                    onChange={(e) => setEditClWdAdj(e.target.value)}
                                    className="h-8 text-xs bg-background"
                                    placeholder="0 (e.g. 2 or -1)"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                    Current: {editingRow.ccl_working_days_display || "0/52"} • Total: {editingRow.ccl_eligible_days ?? 0}d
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

        {/* PL Leave Encashment (Cash-Out) Dialog */}
        <Dialog open={Boolean(encashingRow)} onOpenChange={(val) => !val && setEncashingRow(null)}>
            <DialogContent className="max-w-lg w-[94vw]">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold flex items-center gap-2">
                        <Banknote className="h-4 w-4 text-emerald-600" />
                        Encash Paid Leave (PL) — {year}
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        {encashingRow
                            ? `${encashingRow.employee_name} (${encashingRow.employee_code})`
                            : ""}
                    </DialogDescription>
                </DialogHeader>

                {encashingRow && (
                    <form onSubmit={handleEncashSubmit} className="space-y-4 text-xs">
                        {/* Employee Balance & Salary Summary */}
                        <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3">
                            <div>
                                <p className="text-[10px] text-muted-foreground">Available PL Balance</p>
                                <p className="text-sm font-bold text-blue-700 dark:text-blue-300">
                                    {encashPreview.available} days
                                </p>
                            </div>
                            <div>
                                <p className="text-[10px] text-muted-foreground">Monthly Salary</p>
                                <p className="text-sm font-bold">
                                    ₹{encashPreview.salary.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                </p>
                            </div>
                        </div>

                        {/* Days to Encash & Date */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold block mb-1">
                                    PL Days to Encash *
                                </label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    min="0.5"
                                    max={encashPreview.available}
                                    value={encashDays}
                                    onChange={(e) => setEncashDays(e.target.value)}
                                    className="h-8 text-xs"
                                    placeholder={`e.g. 15 (max ${encashPreview.available})`}
                                    required
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold block mb-1">
                                    Encashment Date
                                </label>
                                <Input
                                    type="date"
                                    value={encashDate}
                                    onChange={(e) => setEncashDate(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>

                        {/* Calculation Basis */}
                        <div className="space-y-2">
                            <label className="text-[11px] font-bold block">
                                Per-Day Rate Calculation Basis
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    { value: "30", label: "Salary ÷ 30", desc: "Calendar month" },
                                    { value: "26", label: "Salary ÷ 26", desc: "Working days" },
                                    { value: "custom", label: "Custom Rate", desc: "Manual ₹/day" },
                                ].map((opt) => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setEncashBasis(opt.value)}
                                        className={`p-2 rounded-lg border text-left transition ${
                                            encashBasis === opt.value
                                                ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-600"
                                                : "border-border hover:bg-muted/40"
                                        }`}
                                    >
                                        <p className="font-bold text-[11px]">{opt.label}</p>
                                        <p className="text-[10px] text-muted-foreground">{opt.desc}</p>
                                    </button>
                                ))}
                            </div>
                            {encashBasis === "custom" && (
                                <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={encashCustomRate}
                                    onChange={(e) => setEncashCustomRate(e.target.value)}
                                    className="h-8 text-xs mt-1"
                                    placeholder="Enter per-day rate in ₹"
                                    required
                                />
                            )}
                        </div>

                        {/* Live Payout Preview */}
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-1.5">
                            <div className="flex justify-between text-[11px]">
                                <span className="text-muted-foreground">Per-Day Rate</span>
                                <span className="font-semibold">
                                    ₹{encashPreview.perDayRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })} / day
                                </span>
                            </div>
                            <div className="flex justify-between text-xs pt-1 border-t border-emerald-200/70 dark:border-emerald-800">
                                <span className="font-bold text-emerald-900 dark:text-emerald-200">
                                    Total Payout ({encashPreview.days} × ₹{encashPreview.perDayRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })})
                                </span>
                                <span className="font-bold text-sm text-emerald-700 dark:text-emerald-300">
                                    ₹{encashPreview.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                </span>
                            </div>
                            <div className="flex justify-between text-[11px]">
                                <span className="text-muted-foreground">PL Remaining After Encashment</span>
                                <span className={`font-bold ${encashPreview.remaining < 0 ? "text-red-600" : "text-blue-700 dark:text-blue-300"}`}>
                                    {encashPreview.remaining} days
                                </span>
                            </div>
                        </div>

                        <div>
                            <label className="text-[11px] font-bold block mb-1">
                                Remarks / Reason (Optional)
                            </label>
                            <Input
                                value={encashReason}
                                onChange={(e) => setEncashReason(e.target.value)}
                                className="h-8 text-xs"
                                placeholder="e.g. Year-end PL encashment payout"
                            />
                        </div>

                        <DialogFooter className="pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEncashingRow(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={encashMutation.isPending || encashPreview.days <= 0 || encashPreview.remaining < 0}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                                {encashMutation.isPending ? "Processing..." : "Confirm Encashment"}
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>

        {/* PL Encashment History Dialog */}
        <Dialog open={historyOpen} onOpenChange={(val) => !val && setHistoryOpen(false)}>
            <DialogContent className="max-w-5xl w-[95vw] max-h-[85vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="pl-6 pr-14 py-4 border-b border-border bg-muted/30 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <DialogTitle className="text-base font-bold flex items-center gap-2">
                                <History className="h-4 w-4 text-emerald-600" />
                                PL Encashment History ({year})
                                {historyEmployee ? ` — ${historyEmployee.employee_name} (${historyEmployee.employee_code})` : " — All Employees"}
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                Complete record of Paid Leave encashment payouts, per-day rates, remaining balances, and audit details.
                            </DialogDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setHistoryColWidths(DEFAULT_HISTORY_COL_WIDTHS)}
                                className="h-7 text-xs"
                                title="Reset column widths to default"
                            >
                                Reset Columns
                            </Button>
                            {historyEmployee && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setHistoryEmployee(null)}
                                    className="h-7 text-xs"
                                >
                                    Show All Employees
                                </Button>
                            )}
                        </div>
                    </div>
                </DialogHeader>

                <div className="flex-1 flex flex-col overflow-hidden p-4 space-y-3">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="rounded-lg border border-border bg-muted/20 p-3">
                            <p className="text-[10px] uppercase font-bold text-muted-foreground">Total Transactions</p>
                            <p className="text-base font-bold mt-0.5">{historyData?.total_records ?? 0}</p>
                        </div>
                        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3">
                            <p className="text-[10px] uppercase font-bold text-blue-800 dark:text-blue-200">Total PL Encashed</p>
                            <p className="text-base font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                                {roundLeave(historyData?.total_days ?? 0)} days
                            </p>
                        </div>
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
                            <p className="text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-200">Total Payout Amount</p>
                            <p className="text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                                ₹{Number(historyData?.total_amount ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>

                    {/* History Table */}
                    <div className="flex-1 overflow-auto rounded-lg border border-border">
                        <table
                            className="text-xs border-collapse table-fixed"
                            style={{
                                width: Math.max(
                                    900,
                                    HISTORY_COLUMNS.reduce((sum, c) => sum + (historyColWidths[c.key] || 110), 0)
                                ),
                                minWidth: "100%",
                            }}
                        >
                            <colgroup>
                                {HISTORY_COLUMNS.map((col) => (
                                    <col key={col.key} style={{ width: historyColWidths[col.key] || 110 }} />
                                ))}
                            </colgroup>
                            <thead className="sticky top-0 bg-muted z-10 border-b border-border text-[11px]">
                                <tr>
                                    {HISTORY_COLUMNS.map((col) => (
                                        <th
                                            key={col.key}
                                            className={`relative p-2.5 font-bold whitespace-nowrap overflow-hidden text-ellipsis select-none group ${
                                                col.align === "right" ? "text-right" : "text-left"
                                            }`}
                                        >
                                            <span>{col.label}</span>
                                            <div
                                                onMouseDown={(e) => startHistoryResize(col.key, e)}
                                                title="Drag to resize column"
                                                className="absolute top-0 right-0 h-full w-2 cursor-col-resize flex items-center justify-center z-20 hover:bg-blue-500/20"
                                            >
                                                <span className="h-4 w-[2px] rounded bg-border group-hover:bg-blue-500/70 transition-colors" />
                                            </div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {historyLoading ? (
                                    <tr>
                                        <td colSpan={9} className="p-8 text-center text-muted-foreground">
                                            Loading encashment history...
                                        </td>
                                    </tr>
                                ) : !historyData?.history?.length ? (
                                    <tr>
                                        <td colSpan={9} className="p-8 text-center text-muted-foreground">
                                            No PL encashment records found for {year}
                                            {historyEmployee ? ` for ${historyEmployee.employee_name}` : ""}.
                                        </td>
                                    </tr>
                                ) : (
                                    historyData.history.map((item) => {
                                        const cleanRemarks = (item.remarks || "").replace(/\s*@\s*/g, " ");
                                        return (
                                            <tr
                                                key={item.id}
                                                className="border-b border-border/60 hover:bg-muted/40 transition-colors"
                                            >
                                                <td className="p-2.5 whitespace-nowrap overflow-hidden text-ellipsis font-mono text-[11px]">{item.date}</td>
                                                <td className="p-2.5 font-semibold whitespace-nowrap overflow-hidden text-ellipsis" title={item.employee_name}>{item.employee_name}</td>
                                                <td className="p-2.5 font-mono text-[11px] whitespace-nowrap overflow-hidden text-ellipsis">{item.employee_code}</td>
                                                <td className="p-2.5 text-right tabular-nums font-semibold text-blue-700 dark:text-blue-300 overflow-hidden text-ellipsis">
                                                    {item.days}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
                                                    {item.per_day_rate != null
                                                        ? `₹${Number(item.per_day_rate).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                                                        : "—"}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap overflow-hidden text-ellipsis">
                                                    {item.amount != null
                                                        ? `₹${Number(item.amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                                                        : "—"}
                                                </td>
                                                <td className="p-2.5 text-right tabular-nums overflow-hidden text-ellipsis">{item.balance_after}</td>
                                                <td className="p-2.5 overflow-hidden text-ellipsis whitespace-nowrap" title={cleanRemarks}>
                                                    {cleanRemarks || "—"}
                                                </td>
                                                <td className="p-2.5 whitespace-nowrap overflow-hidden text-ellipsis" title={item.created_by}>{item.created_by}</td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <DialogFooter className="px-6 py-3 border-t border-border bg-muted/20 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => setHistoryOpen(false)}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        </>
    );
}
