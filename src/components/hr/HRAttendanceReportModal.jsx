import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Download,
    RefreshCw,
    Search,
    BarChart3,
    Filter,
} from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRAttendanceReport,
    exportHRAttendanceReportExcel,
} from "@/lib/api";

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

const YEAR_OPTIONS = Array.from({ length: Math.max(2026, new Date().getFullYear()) - 2026 + 1 }, (_, i) => 2026 + i);

const STATUS_FILTER_OPTIONS = [
    { key: "present", label: "Present (P)" },
    { key: "tr", label: "Travel (TR)" },
    { key: "pl", label: "Paid Leave / Half Day (PL)" },
    { key: "ccl", label: "Casual Leave (CCL)" },
    { key: "wo", label: "Weekly Off (WO)" },
    { key: "cl", label: "Comp. Leave (CL)" },
    { key: "hol", label: "Holiday (HOL)" },
    { key: "a", label: "Absent (A)" },
    { key: "h", label: "Half Day (H)" },
    { key: "ul", label: "Unpaid Leave (UL)" },
    { key: "ot_hours", label: "Overtime (OT Hrs)" },
];

export default function HRAttendanceReportModal({
    open,
    onClose,
    groups = [],
    locations = [],
    defaultMonth,
    defaultYear,
}) {
    const now = new Date();
    const [mode, setMode] = useState("month"); // "month" | "year"
    const [month, setMonth] = useState(Number(defaultMonth) || now.getMonth() + 1);
    const [year, setYear] = useState(Number(defaultYear) || now.getFullYear());
    const [searchName, setSearchName] = useState("");
    const [searchCode, setSearchCode] = useState("");
    const [groupFilter, setGroupFilter] = useState("");
    const [locationFilter, setLocationFilter] = useState("");
    const [selectedStatusFilters, setSelectedStatusFilters] = useState([]);
    const [filterMenuOpen, setFilterMenuOpen] = useState(false);
    const [exporting, setExporting] = useState(false);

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
        queryKey: ["hr-attendance-report", queryParams],
        queryFn: () => fetchHRAttendanceReport(queryParams),
        enabled: open,
    });

    const handleExport = async () => {
        try {
            setExporting(true);
            await exportHRAttendanceReportExcel(queryParams);
            toast.success("Attendance report exported to Excel");
        } catch (err) {
            toast.error(err?.message || "Excel export failed");
        } finally {
            setExporting(false);
        }
    };

    const rawEmployees = data?.employees || [];
    const employees = useMemo(() => {
        if (selectedStatusFilters.length === 0) return rawEmployees;
        return rawEmployees.filter((row) =>
            selectedStatusFilters.some((key) => Number(row[key] || 0) > 0)
        );
    }, [rawEmployees, selectedStatusFilters]);

    const toggleStatusFilter = (key) => {
        setSelectedStatusFilters((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    const monthLabel = MONTH_OPTIONS.find((m) => m.value === month)?.label || "";
    const periodText = mode === "year" ? `Full Year ${year}` : `${monthLabel} ${year}`;

    return (
        <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
            <DialogContent className="max-w-[96vw] w-[96vw] max-h-[92vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="pl-6 pr-14 py-4 border-b border-border bg-muted/30 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <DialogTitle className="text-base font-bold flex items-center gap-2">
                                <BarChart3 className="h-5 w-5 text-blue-600" />
                                Employee Attendance Report ({periodText})
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                Complete month-wise and full year-wise attendance summary for all employees
                            </DialogDescription>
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
                                    Full Year-wise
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
                    <div className={`grid grid-cols-1 sm:grid-cols-2 ${mode === "month" ? "md:grid-cols-7" : "md:grid-cols-6"} gap-2.5 bg-muted/20 p-3 rounded-lg border border-border text-xs`}>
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
                                Code
                            </label>
                            <Input
                                value={searchCode}
                                onChange={(e) => setSearchCode(e.target.value)}
                                placeholder="e.g. EC-101"
                                className="h-8 text-xs"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                Group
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

                        <div>
                            <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                                Filter
                            </label>
                            <Popover open={filterMenuOpen} onOpenChange={setFilterMenuOpen}>
                                <PopoverTrigger asChild>
                                    <Button
                                        type="button"
                                        variant={selectedStatusFilters.length > 0 ? "default" : "outline"}
                                        size="sm"
                                        className="w-full h-8 justify-between text-xs px-2.5"
                                    >
                                        <span className="flex items-center gap-1.5 truncate">
                                            <Filter className="h-3.5 w-3.5 shrink-0" />
                                            {selectedStatusFilters.length > 0
                                                ? `Filter (${selectedStatusFilters.length})`
                                                : "All Status"}
                                        </span>
                                        <span className="text-[10px] opacity-70">▾</span>
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-64 p-2.5 z-50">
                                    <div className="flex items-center justify-between pb-2 border-b border-border">
                                        <span className="text-xs font-bold">Filter by Attendance</span>
                                        {selectedStatusFilters.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setSelectedStatusFilters([])}
                                                className="text-[11px] font-semibold text-blue-600 hover:underline"
                                            >
                                                Clear All
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-72 overflow-y-auto space-y-0.5 py-1.5">
                                        {STATUS_FILTER_OPTIONS.map((opt) => {
                                            const checked = selectedStatusFilters.includes(opt.key);
                                            return (
                                                <label
                                                    key={opt.key}
                                                    className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted cursor-pointer text-xs"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => toggleStatusFilter(opt.key)}
                                                        className="rounded border-input"
                                                    />
                                                    <span className={checked ? "font-semibold text-foreground" : "text-muted-foreground"}>
                                                        {opt.label}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                    <div className="pt-1.5 border-t border-border flex justify-end">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setFilterMenuOpen(false)}
                                            className="h-7 px-3 text-[11px]"
                                        >
                                            Done
                                        </Button>
                                    </div>
                                </PopoverContent>
                            </Popover>
                        </div>
                    </div>

                    {/* Attendance Summary Table */}
                    <div className="flex-1 overflow-auto rounded-lg border border-border">
                        <table className="w-full text-xs border-collapse">
                            <thead className="sticky top-0 bg-muted z-10 border-b border-border text-[11px]">
                                <tr>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">S.No.</th>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">Employee Name</th>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">Employee Code</th>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">Designation</th>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">Group</th>
                                    <th className="p-2 text-left font-bold whitespace-nowrap">Location</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">Present (P)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300">Travel (TR)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300">Paid Leave / Half Day (PL)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-300">Casual Leave (CCL)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap">Weekly Off (WO)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-cyan-50/70 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-300">Comp. Leave (CL)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-purple-50/70 dark:bg-purple-950/30 text-purple-800 dark:text-purple-300">Holiday (HOL)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300">Absent (A)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">Half Day (H)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">Unpaid Leave (UL)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-amber-100/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">Overtime (OT Hrs)</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Total Present</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Out Of</th>
                                    <th className="p-2 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Percentage</th>
                                </tr>
                            </thead>
                            <tbody>
                                {isLoading ? (
                                    <tr>
                                        <td colSpan={20} className="p-8 text-center text-muted-foreground">
                                            Loading attendance report for {periodText}...
                                        </td>
                                    </tr>
                                ) : employees.length === 0 ? (
                                    <tr>
                                        <td colSpan={20} className="p-8 text-center text-muted-foreground">
                                            No employees found matching filters.
                                        </td>
                                    </tr>
                                ) : (
                                    employees.map((row) => (
                                        <tr
                                            key={row.employee_id}
                                            className="border-b border-border/60 hover:bg-muted/40 transition-colors"
                                        >
                                            <td className="p-2 text-muted-foreground">{row.s_no}</td>
                                            <td className="p-2 font-semibold whitespace-nowrap">{row.employee_name}</td>
                                            <td className="p-2 font-mono text-[11px] whitespace-nowrap">{row.employee_code}</td>
                                            <td className="p-2 whitespace-nowrap">{row.designation || "—"}</td>
                                            <td className="p-2 whitespace-nowrap">{row.group_name || "—"}</td>
                                            <td className="p-2 whitespace-nowrap">{row.location || "—"}</td>
                                            <td className="p-2 text-right tabular-nums font-semibold text-emerald-700">{row.present}</td>
                                            <td className="p-2 text-right tabular-nums text-teal-700">{row.tr}</td>
                                            <td className="p-2 text-right tabular-nums text-blue-700">{row.pl}</td>
                                            <td className="p-2 text-right tabular-nums text-indigo-700">{row.ccl}</td>
                                            <td className="p-2 text-right tabular-nums">{row.wo}</td>
                                            <td className="p-2 text-right tabular-nums text-cyan-700">{row.cl}</td>
                                            <td className="p-2 text-right tabular-nums text-purple-700">{row.hol}</td>
                                            <td className="p-2 text-right tabular-nums text-red-600">{row.a}</td>
                                            <td className="p-2 text-right tabular-nums text-amber-700">{row.h}</td>
                                            <td className="p-2 text-right tabular-nums text-rose-600">{row.ul}</td>
                                            <td className="p-2 text-right tabular-nums font-semibold text-amber-800">{row.ot_hours || 0}</td>
                                            <td className="p-2 text-right tabular-nums font-extrabold bg-muted/40">{row.total_present}</td>
                                            <td className="p-2 text-right tabular-nums text-muted-foreground bg-muted/40">{row.out_of}</td>
                                            <td className="p-2 text-right tabular-nums bg-muted/40">
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        row.percentage >= 80
                                                            ? "border-emerald-300 text-emerald-700 bg-emerald-50"
                                                            : row.percentage >= 50
                                                            ? "border-amber-300 text-amber-700 bg-amber-50"
                                                            : "border-rose-300 text-rose-700 bg-rose-50"
                                                    }
                                                >
                                                    {row.percentage}%
                                                </Badge>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <DialogFooter className="px-6 py-3 border-t border-border bg-muted/20 shrink-0 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground mr-auto">
                        Showing <b>{employees.length}</b> employee(s) • Period: <b>{periodText}</b> (Out of <b>{data?.out_of ?? (mode === "year" ? 365 : 30)}</b> days)
                    </span>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
