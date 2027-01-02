import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    Download,
    RefreshCw,
    Search,
    BarChart3,
    Filter,
    Eye,
    CalendarDays,
    Clock,
} from "lucide-react";
import { toast } from "sonner";
import {
    fetchHRAttendanceReport,
    fetchHRAttendanceReportEmployeeDetails,
    exportHRAttendanceReportExcel,
    fetchHRGroups,
    fetchHRLocations,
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

export default function HRAttendanceReportPage() {
    const now = new Date();
    const [mode, setMode] = useState("month"); // "month" | "year"
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());
    const [searchName, setSearchName] = useState("");
    const [searchCode, setSearchCode] = useState("");
    const [groupFilter, setGroupFilter] = useState("");
    const [locationFilter, setLocationFilter] = useState("");
    const [selectedStatusFilters, setSelectedStatusFilters] = useState([]);
    const [filterMenuOpen, setFilterMenuOpen] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [viewEmp, setViewEmp] = useState(null);
    const [detailYear, setDetailYear] = useState(now.getFullYear());
    const [detailMonthFilter, setDetailMonthFilter] = useState("ALL");
    const [detailStatusFilter, setDetailStatusFilter] = useState("ALL");

    const openEmployeeDetails = (row, statusFilter = "ALL") => {
        setDetailYear(year);
        setDetailMonthFilter("ALL");
        setDetailStatusFilter(statusFilter);
        setViewEmp(row);
    };

    const { data: empDetailData, isLoading: empDetailLoading } = useQuery({
        queryKey: ["hr-attendance-report-emp", viewEmp?.employee_id, detailYear, detailMonthFilter],
        queryFn: () =>
            fetchHRAttendanceReportEmployeeDetails(viewEmp.employee_id, {
                mode: detailMonthFilter === "ALL" ? "year" : "month",
                year: detailYear,
                month: detailMonthFilter === "ALL" ? undefined : Number(detailMonthFilter),
            }),
        enabled: !!viewEmp?.employee_id,
    });

    const { data: rawGroups = [] } = useQuery({
        queryKey: ["hr-groups"],
        queryFn: fetchHRGroups,
    });
    const { data: rawLocations = [] } = useQuery({
        queryKey: ["hr-meta-locations"],
        queryFn: fetchHRLocations,
    });
    const groups = Array.isArray(rawGroups) ? rawGroups : [];
    const locations = Array.isArray(rawLocations) ? rawLocations : [];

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
        <div className="space-y-4">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border shadow-xs">
                <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600">
                        <BarChart3 className="h-5 w-5" />
                    </div>
                    <div>
                        <h2 className="text-sm font-bold">Employee Attendance Report ({periodText})</h2>
                        <p className="text-xs text-muted-foreground">
                            Showing <b>{employees.length}</b> employee(s) • Out of <b>{data?.out_of ?? (mode === "year" ? 365 : 30)}</b> days
                        </p>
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

            {/* Filters */}
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${mode === "month" ? "md:grid-cols-7" : "md:grid-cols-6"} gap-2.5 bg-card p-3.5 rounded-xl border border-border text-xs`}>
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
            <div className="overflow-auto rounded-xl border border-border bg-card max-h-[calc(100vh-280px)]">
                <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted z-20 border-b border-border text-[11px]">
                        <tr>
                            <th className="sticky left-0 top-0 z-30 bg-muted p-2.5 text-left font-bold whitespace-nowrap w-[56px] min-w-[56px]">S.No.</th>
                            <th className="sticky left-[56px] top-0 z-30 bg-muted p-2.5 text-left font-bold whitespace-nowrap border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">Employee Name</th>
                            <th className="p-2.5 text-left font-bold whitespace-nowrap">Employee Code</th>
                            <th className="p-2.5 text-left font-bold whitespace-nowrap">Designation</th>
                            <th className="p-2.5 text-left font-bold whitespace-nowrap">Group</th>
                            <th className="p-2.5 text-left font-bold whitespace-nowrap">Location</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">Present (P)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300">Travel (TR)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300">Paid Leave / Half Day (PL)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-300">Casual Leave (CCL)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap">Weekly Off (WO)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-cyan-50/70 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-300">Comp. Leave (CL)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-purple-50/70 dark:bg-purple-950/30 text-purple-800 dark:text-purple-300">Holiday (HOL)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300">Absent (A)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">Half Day (H)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">Unpaid Leave (UL)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-amber-100/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">Overtime (OT Hrs)</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Total Present</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Out Of</th>
                            <th className="p-2.5 text-right font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Percentage</th>
                            <th className="p-2.5 text-center font-bold whitespace-nowrap bg-slate-200/70 dark:bg-slate-800">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={21} className="p-8 text-center text-muted-foreground">
                                    Loading attendance report for {periodText}...
                                </td>
                            </tr>
                        ) : employees.length === 0 ? (
                            <tr>
                                <td colSpan={21} className="p-8 text-center text-muted-foreground">
                                    No employees found matching filters.
                                </td>
                            </tr>
                        ) : (
                            employees.map((row) => (
                                <tr
                                    key={row.employee_id}
                                    onClick={() => openEmployeeDetails(row, "ALL")}
                                    className="group border-b border-border/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors cursor-pointer"
                                    title="Click to view year-wise attendance details"
                                >
                                    <td className="sticky left-0 z-10 bg-card group-hover:bg-blue-50 dark:group-hover:bg-slate-900 p-2.5 text-muted-foreground w-[56px] min-w-[56px] transition-colors">{row.s_no}</td>
                                    <td className="sticky left-[56px] z-10 bg-card group-hover:bg-blue-50 dark:group-hover:bg-slate-900 p-2.5 font-semibold whitespace-nowrap text-blue-700 dark:text-blue-400 hover:underline border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] transition-colors">{row.employee_name}</td>
                                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap text-blue-700 dark:text-blue-400 hover:underline">{row.employee_code}</td>
                                    <td className="p-2.5 whitespace-nowrap hover:underline">{row.designation || "—"}</td>
                                    <td className="p-2.5 whitespace-nowrap hover:underline">{row.group_name || "—"}</td>
                                    <td className="p-2.5 whitespace-nowrap hover:underline">{row.location || "—"}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "P"); }}
                                        className="p-2.5 text-right tabular-nums font-semibold text-emerald-700 hover:underline"
                                    >{row.present}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "TR"); }}
                                        className="p-2.5 text-right tabular-nums text-teal-700 hover:underline"
                                    >{row.tr}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "PL"); }}
                                        className="p-2.5 text-right tabular-nums text-blue-700 hover:underline"
                                    >{row.pl}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "CCL"); }}
                                        className="p-2.5 text-right tabular-nums text-indigo-700 hover:underline"
                                    >{row.ccl}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "WO"); }}
                                        className="p-2.5 text-right tabular-nums hover:underline"
                                    >{row.wo}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "CL"); }}
                                        className="p-2.5 text-right tabular-nums text-cyan-700 hover:underline"
                                    >{row.cl}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "HOL"); }}
                                        className="p-2.5 text-right tabular-nums text-purple-700 hover:underline"
                                    >{row.hol}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "A"); }}
                                        className="p-2.5 text-right tabular-nums text-red-600 hover:underline"
                                    >{row.a}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "HALF"); }}
                                        className="p-2.5 text-right tabular-nums text-amber-700 hover:underline"
                                    >{row.h}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "UL"); }}
                                        className="p-2.5 text-right tabular-nums text-rose-600 hover:underline"
                                    >{row.ul}</td>
                                    <td
                                        onClick={(e) => { e.stopPropagation(); openEmployeeDetails(row, "OT"); }}
                                        className="p-2.5 text-right tabular-nums font-semibold text-amber-800 hover:underline"
                                    >{row.ot_hours || 0}</td>
                                    <td className="p-2.5 text-right tabular-nums font-extrabold bg-muted/40 hover:underline">{row.total_present}</td>
                                    <td className="p-2.5 text-right tabular-nums text-muted-foreground bg-muted/40 hover:underline">{row.out_of}</td>
                                    <td className="p-2.5 text-right tabular-nums bg-muted/40">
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
                                    <td className="p-2.5 text-center bg-muted/40" onClick={(e) => e.stopPropagation()}>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            onClick={() => openEmployeeDetails(row, "ALL")}
                                            className="h-7 w-7 text-muted-foreground hover:text-blue-600 hover:bg-blue-50"
                                            title="View Employee Day-wise Details"
                                        >
                                            <Eye className="h-4 w-4" />
                                        </Button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Employee Day-wise Attendance Detail Modal (Year-wise) */}
            <Dialog open={!!viewEmp} onOpenChange={(open) => !open && setViewEmp(null)}>
                <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col">
                    <DialogHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <div>
                                <DialogTitle className="flex items-center gap-2 text-base">
                                    <CalendarDays className="h-5 w-5 text-blue-600" />
                                    <span>
                                        {viewEmp?.employee_name} ({viewEmp?.employee_code}) — Year {detailYear} Attendance Details
                                    </span>
                                </DialogTitle>
                                <DialogDescription className="text-xs mt-1">
                                    Complete year-wise employee summary and date-wise attendance, leave, half-day, and overtime breakdown.
                                </DialogDescription>
                            </div>
                            <div className="flex items-center gap-2">
                                <select
                                    value={detailYear}
                                    onChange={(e) => {
                                        setDetailYear(Number(e.target.value));
                                        setDetailMonthFilter("ALL");
                                    }}
                                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                                >
                                    {YEAR_OPTIONS.map((y) => (
                                        <option key={y} value={y}>
                                            Year {y}
                                        </option>
                                    ))}
                                </select>
                                <select
                                    value={detailMonthFilter}
                                    onChange={(e) => setDetailMonthFilter(e.target.value)}
                                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                                >
                                    <option value="ALL">All Months</option>
                                    {MONTH_OPTIONS.map((m) => (
                                        <option key={m.value} value={String(m.value)}>
                                            {m.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </DialogHeader>

                    {empDetailLoading ? (
                        <div className="py-10 text-center text-xs text-muted-foreground">
                            Loading year-wise attendance details...
                        </div>
                    ) : (() => {
                        const sum = empDetailData?.summary || viewEmp || {};
                        const allRecs = empDetailData?.records || [];
                        const monthRecs = detailMonthFilter === "ALL"
                            ? allRecs
                            : allRecs.filter((r) => (new Date(r.date).getMonth() + 1) === Number(detailMonthFilter));
                        const filterTabs = [
                            ["ALL", `All Days (${monthRecs.length})`],
                            ["P", "Present"],
                            ["A", "Absent"],
                            ["PL", "Paid Leave"],
                            ["UL", "Unpaid Leave"],
                            ["HALF", "Half Day"],
                            ["CCL", "Casual Leave"],
                            ["CL", "Comp. Leave"],
                            ["TR", "Travel"],
                            ["WO", "Weekly Off"],
                            ["HOL", "Holiday"],
                            ["OT", "Overtime"],
                        ];
                        const filteredRecs = monthRecs.filter((r) => {
                            if (detailStatusFilter === "ALL") return true;
                            if (detailStatusFilter === "PL") {
                                return ["PL", "HD", "HP"].includes(r.status);
                            }
                            if (detailStatusFilter === "P") {
                                return r.status === "P" || ["HD", "HP"].includes(r.status) || (["PL", "CCL"].includes(r.status) && Number(r.leave_duration) === 0.5);
                            }
                            if (detailStatusFilter === "HALF") {
                                return r.status === "H";
                            }
                            if (detailStatusFilter === "OT") return Number(r.ot_hours || 0) > 0;
                            return r.status === detailStatusFilter;
                        });

                        return (
                            <div className="space-y-4 overflow-y-auto pr-1">
                                {/* Employee Info */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-lg border bg-muted/30 p-3 text-xs">
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Category</span>
                                        <span className="font-semibold">{empDetailData?.employee?.category || "—"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Designation</span>
                                        <span className="font-semibold">{empDetailData?.employee?.designation || viewEmp?.designation || "—"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Group</span>
                                        <span className="font-semibold">{empDetailData?.employee?.group_name || viewEmp?.group_name || "—"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Location</span>
                                        <span className="font-semibold">{empDetailData?.employee?.location || viewEmp?.location || "—"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Mobile</span>
                                        <span className="font-semibold">{empDetailData?.employee?.mobile || "—"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Joining Date</span>
                                        <span className="font-semibold">
                                            {empDetailData?.employee?.date_of_joining
                                                ? new Date(empDetailData.employee.date_of_joining).toLocaleDateString("en-IN")
                                                : "—"}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">Weekly Off</span>
                                        <span className="font-semibold">{empDetailData?.employee?.weekly_off_day || "Sunday"}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] uppercase text-muted-foreground block">
                                            {detailMonthFilter === "ALL" ? "Year Total Present / %" : "Month Total Present / %"}
                                        </span>
                                        <span className="font-bold text-blue-700">
                                            {sum.total_present ?? 0} / {sum.out_of ?? 0} ({sum.percentage ?? 0}%)
                                        </span>
                                    </div>
                                </div>

                                {/* Summary Counts (Year-wise) */}
                                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
                                    {[
                                        ["Present (P)", sum.present ?? 0, "bg-emerald-50 text-emerald-800 border-emerald-200"],
                                        ["Absent (A)", sum.a ?? 0, "bg-red-50 text-red-700 border-red-200"],
                                        ["Paid Leave (PL)", sum.pl ?? 0, "bg-blue-50 text-blue-800 border-blue-200"],
                                        ["Unpaid Leave (UL)", sum.ul ?? 0, "bg-rose-50 text-rose-700 border-rose-200"],
                                        ["Half Day (H)", sum.h ?? 0, "bg-amber-50 text-amber-800 border-amber-200"],
                                        ["Casual Leave (CCL)", sum.ccl ?? 0, "bg-indigo-50 text-indigo-800 border-indigo-200"],
                                        ["Travel (TR)", sum.tr ?? 0, "bg-teal-50 text-teal-800 border-teal-200"],
                                        ["Weekly Off (WO)", sum.wo ?? 0, "bg-slate-50 text-slate-700 border-slate-200"],
                                        ["Comp. Leave (CL)", sum.cl ?? 0, "bg-cyan-50 text-cyan-800 border-cyan-200"],
                                        ["Holiday (HOL)", sum.hol ?? 0, "bg-purple-50 text-purple-800 border-purple-200"],
                                        ["Overtime (OT)", `${sum.ot_hours ?? 0} hrs`, "bg-amber-100/70 text-amber-900 border-amber-300"],
                                        ["Total Present", `${sum.total_present ?? 0} / ${sum.out_of ?? 0}`, "bg-slate-100 text-slate-900 border-slate-300"],
                                    ].map(([lbl, val, cls]) => (
                                        <div key={lbl} className={`rounded-lg border px-2.5 py-1.5 ${cls}`}>
                                            <div className="text-[10px] font-semibold opacity-80">{lbl}</div>
                                            <div className="text-sm font-bold tabular-nums">{val}</div>
                                        </div>
                                    ))}
                                </div>

                                {/* Leave Balance (Paid Leave & Casual Leave Remaining) */}
                                {empDetailData?.leave_balance && (() => {
                                    const plBal = empDetailData.leave_balance.paid_leave || {};
                                    const cclBal = empDetailData.leave_balance.casual_leave || {};
                                    const plRem = Number(plBal.available_balance ?? 0);
                                    const cclRem = Number(cclBal.remaining_balance ?? 0);
                                    const plUsed = Number(plBal.total_used ?? 0);
                                    const cclUsed = Number(cclBal.total_used ?? 0);
                                    const plTotal = Math.round((plRem + plUsed) * 100) / 100;
                                    const cclTotal = Math.round((cclRem + cclUsed) * 100) / 100;
                                    const totalRem = Math.round((plRem + cclRem) * 100) / 100;
                                    const totalUsed = Math.round((plUsed + cclUsed) * 100) / 100;
                                    return (
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                                            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-blue-900">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                                                    Paid Leave (PL) Remaining
                                                </div>
                                                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                                                    <span className="text-base font-extrabold tabular-nums">{plRem}</span>
                                                    <span className="text-[11px] text-blue-700/80">
                                                        Total: {plTotal} • Used: {plUsed}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-indigo-900">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                                                    Casual Leave (CCL) Remaining
                                                </div>
                                                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                                                    <span className="text-base font-extrabold tabular-nums">{cclRem}</span>
                                                    <span className="text-[11px] text-indigo-700/80">
                                                        Total: {cclTotal} • Used: {cclUsed}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-emerald-900">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                                                    Total Leave Balance (PL + CCL)
                                                </div>
                                                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                                                    <span className="text-base font-extrabold tabular-nums">{totalRem}</span>
                                                    <span className="text-[11px] text-emerald-700/80">
                                                        Used: {totalUsed} • {detailMonthFilter === "ALL" ? `Year ${detailYear}` : `${MONTH_OPTIONS.find((m) => String(m.value) === detailMonthFilter)?.label || ""} ${detailYear}`}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })()}

                                {/* Day-wise Filter Tabs */}
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {filterTabs.map(([k, label]) => (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => setDetailStatusFilter(k)}
                                                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                                    detailStatusFilter === k
                                                        ? "bg-[#183260] text-white border-[#183260]"
                                                        : "bg-background text-muted-foreground border-border hover:text-foreground"
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="max-h-72 overflow-y-auto rounded-lg border">
                                        <table className="w-full text-xs border-collapse">
                                            <thead className="sticky top-0 bg-muted border-b text-[11px]">
                                                <tr>
                                                    <th className="p-2 text-left">S.No</th>
                                                    <th className="p-2 text-left">Date</th>
                                                    <th className="p-2 text-left">Day</th>
                                                    <th className="p-2 text-left">Status</th>
                                                    <th className="p-2 text-left">Leave / Duration</th>
                                                    <th className="p-2 text-left">Overtime (OT)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {filteredRecs.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
                                                            No records found for this filter.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    filteredRecs.map((rec, i) => (
                                                        <tr key={rec.date} className="hover:bg-muted/30">
                                                            <td className="p-2 text-muted-foreground">{i + 1}</td>
                                                            <td className="p-2 font-mono font-semibold">
                                                                {new Date(rec.date).toLocaleDateString("en-IN", {
                                                                    day: "2-digit",
                                                                    month: "short",
                                                                    year: "numeric",
                                                                })}
                                                            </td>
                                                            <td className="p-2 text-muted-foreground">{rec.day}</td>
                                                            <td className="p-2">
                                                                <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                                                    rec.status === "P" ? "bg-emerald-100 text-emerald-800" :
                                                                    rec.status === "A" ? "bg-red-100 text-red-700" :
                                                                    ["PL", "HD", "HP"].includes(rec.status) ? "bg-blue-100 text-blue-800" :
                                                                    rec.status === "UL" ? "bg-rose-100 text-rose-700" :
                                                                    rec.status === "H" ? "bg-amber-100 text-amber-800" :
                                                                    rec.status === "TR" ? "bg-teal-100 text-teal-800" :
                                                                    rec.status === "WO" ? "bg-slate-100 text-slate-700" :
                                                                    rec.status === "HOL" ? "bg-purple-100 text-purple-800" :
                                                                    "bg-indigo-100 text-indigo-800"
                                                                }`}>
                                                                    {rec.status} — {rec.status_label}
                                                                </span>
                                                            </td>
                                                            <td className="p-2 text-muted-foreground">
                                                                {rec.leave_duration != null
                                                                    ? (Number(rec.leave_duration) === 0.5 ? "Half Day (0.5)" : "Full Day (1.0)")
                                                                    : (rec.status === "H" || rec.status === "HD" || rec.status === "HP" ? "Half Day (0.5)" : "—")}
                                                            </td>
                                                            <td className="p-2">
                                                                {rec.ot_hours > 0 ? (
                                                                    <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                                                        <Clock className="h-3 w-3" />
                                                                        {rec.ot_hours} hrs{rec.ot_remarks ? ` (${rec.ot_remarks})` : ""}
                                                                    </span>
                                                                ) : "—"}
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
