import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
    Users,
    UserCheck,
    CalendarCheck,
    CalendarX,
    IndianRupee,
    CheckCircle2,
    Clock,
    UserPlus,
    CalendarDays,
    Calendar,
    Lock,
    History,
    Search,
    ShieldCheck,
    HeartPulse,
    Cake,
} from "lucide-react";
import HRBirthdaySettingsModal from "@/components/hr/HRBirthdaySettingsModal";
import { fetchHRDashboard, fetchPFDetails, fetchESIDetails, resolveFileUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

const StatCard = ({ icon: Icon, label, value, detail, accent = "bg-blue-50 text-blue-700", iconBg = "bg-blue-100", onClick, compact = false }) => (
    <div
        onClick={onClick}
        className={cn(
            "rounded-xl border border-border/70 bg-card shadow-sm transition-all hover:shadow-md",
            compact ? "p-3.5" : "p-5",
            onClick && "cursor-pointer hover:border-primary/50"
        )}
    >
        <div className={cn("flex items-start justify-between", compact ? "gap-2" : "gap-3")}>
            <div className="min-w-0">
                <p className={cn(
                    "font-semibold uppercase tracking-wider text-muted-foreground leading-tight",
                    compact ? "text-[10px]" : "text-xs"
                )}>
                    {label}
                </p>
                <p className={cn(
                    "font-bold tracking-tight text-foreground",
                    compact ? "mt-1.5 text-xl sm:text-2xl" : "mt-2 text-2xl sm:text-3xl"
                )}>
                    {value}
                </p>
                {detail && (
                    <p className={cn(
                        "text-muted-foreground leading-snug",
                        compact ? "mt-0.5 text-[10px]" : "mt-1 text-xs"
                    )}>
                        {detail}
                    </p>
                )}
            </div>
            <div className={cn(
                "grid shrink-0 place-items-center rounded-xl",
                compact ? "h-9 w-9" : "h-12 w-12",
                iconBg,
                accent
            )}>
                <Icon className={compact ? "h-4 w-4" : "h-6 w-6"} />
            </div>
        </div>
    </div>
);

export default function HRDashboard() {
    const navigate = useNavigate();
    const { user, applicationRole } = useAuth();
    const deptTitle = "HR Department";
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("hr") === "admin");
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const [selectedDay, setSelectedDay] = useState(yesterday.getDate());
    const [selectedMonth, setSelectedMonth] = useState(yesterday.getMonth() + 1);
    const [selectedYear, setSelectedYear] = useState(yesterday.getFullYear());
    const [detailType, setDetailType] = useState(null); // null | "present" | "leave"
    const [detailSearch, setDetailSearch] = useState("");
    const [statDetailModal, setStatDetailModal] = useState(null); // null | "pf" | "esi"
    const [statDetailSearch, setStatDetailSearch] = useState("");
    const [birthdayModalOpen, setBirthdayModalOpen] = useState(false);
    const isSuperAdmin = Boolean(user?.is_super_admin);

    const { data: statDetailData, isLoading: statDetailLoading } = useQuery({
        queryKey: ["hr-dashboard-stat-detail", statDetailModal],
        queryFn: () => (statDetailModal === "pf" ? fetchPFDetails() : fetchESIDetails()),
        enabled: Boolean(statDetailModal),
    });

    const daysInSelectedMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const effectiveDay = selectedDay === 0 ? 0 : Math.min(selectedDay, daysInSelectedMonth);

    const { data: stats, isLoading } = useQuery({
        queryKey: ["hr-dashboard", selectedMonth, selectedYear, effectiveDay],
        queryFn: () => fetchHRDashboard({ month: selectedMonth, year: selectedYear, day: effectiveDay }),
        refetchInterval: 30000,
    });

    const formatCurrency = (val) => {
        const num = Number(val || 0);
        return "₹" + num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
    };

    const isCurrentMonth = selectedMonth === today.getMonth() + 1 && selectedYear === today.getFullYear();
    const isYesterdayMonth = selectedMonth === yesterday.getMonth() + 1 && selectedYear === yesterday.getFullYear();
    const isTodaySelected = isCurrentMonth && effectiveDay === today.getDate();
    const isYesterdaySelected = isYesterdayMonth && effectiveDay === yesterday.getDate();
    const isDaySelected = effectiveDay > 0;
    const monthName = MONTH_NAMES[selectedMonth - 1];
    const selectedDateLabel = isDaySelected
        ? `${String(effectiveDay).padStart(2, "0")} ${monthName.slice(0, 3)} ${selectedYear}`
        : `${monthName} ${selectedYear}`;

    return (
        <div className="space-y-6">
            {/* Top Banner / Welcome */}
            <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-slate-950 via-[#132c58] to-indigo-900 p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-8">
                <div>
                    <span className="inline-block rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-cyan-300 backdrop-blur-sm border border-cyan-400/30">
                        Human Resource Management System
                    </span>
                    <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{deptTitle} Dashboard</h1>
                    <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                        Real-time overview of workforce, attendance status, and monthly salary processing.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                        <Button
                            onClick={() => navigate("/hr/employees")}
                            variant="secondary"
                            className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow font-semibold text-xs"
                        >
                            <UserPlus className="mr-1.5 h-4 w-4" />
                            Manage Employees
                        </Button>
                    )}
                    <Button
                        onClick={() => navigate("/hr/attendance")}
                        variant="outline"
                        className="border-white/30 bg-white/10 text-white hover:bg-white/20 text-xs"
                    >
                        <CalendarDays className="mr-1.5 h-4 w-4" />
                        Attendance Register
                    </Button>
                    {isSuperAdmin && (
                        <Button
                            onClick={() => setBirthdayModalOpen(true)}
                            variant="outline"
                            className="border-pink-300/50 bg-pink-500/20 text-pink-100 hover:bg-pink-500/35 text-xs font-semibold"
                        >
                            <Cake className="mr-1.5 h-4 w-4" />
                            Birthday Display
                        </Button>
                    )}
                </div>
            </div>

            {/* Today's Birthday Highlight Card — ONLY rendered when at least 1 selected employee has a birthday today */}
            {Array.isArray(stats?.today_birthdays) && stats.today_birthdays.length > 0 && (
                <section className="relative overflow-hidden rounded-2xl border border-rose-200/80 bg-gradient-to-br from-[#fff9f5] via-[#fff5f7] to-[#fdf4e7] dark:from-rose-950/35 dark:via-slate-900 dark:to-amber-950/25 px-5 py-4 sm:px-6 sm:py-5 shadow-sm">
                    {/* Subtle classic ambient glow & confetti accents */}
                    <div className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-rose-200/35 blur-2xl" />
                    <div className="pointer-events-none absolute -right-10 -bottom-10 h-32 w-32 rounded-full bg-amber-200/40 blur-2xl" />
                    <span className="pointer-events-none select-none absolute top-3 right-5 flex items-center gap-1.5 text-lg opacity-85" aria-hidden="true">
                        <span>🎈</span>
                        <span>✨</span>
                        <span>🎉</span>
                    </span>
                    <span className="pointer-events-none select-none hidden sm:block absolute bottom-2 right-12 h-1.5 w-1.5 rounded-full bg-rose-300/70" />
                    <span className="pointer-events-none select-none hidden sm:block absolute top-10 right-24 h-1.5 w-1.5 rounded-full bg-amber-300/80" />
                    <span className="pointer-events-none select-none hidden sm:block absolute bottom-4 left-1/3 h-1 w-1 rounded-full bg-pink-300/80" />

                    <div
                        className={cn(
                            "relative flex flex-col gap-4",
                            stats.today_birthdays.length === 1 && "md:flex-row md:items-center md:justify-between md:gap-6 md:pr-24"
                        )}
                    >
                        {/* Left celebration greeting */}
                        <div className="flex items-center gap-3.5 shrink-0">
                            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose-400 via-pink-500 to-amber-400 p-[1.5px] shadow-sm">
                                <div className="grid h-full w-full place-items-center rounded-[14px] bg-white/95 dark:bg-slate-900 text-2xl">
                                    🎂
                                </div>
                            </div>
                            <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/80 bg-white/80 dark:bg-rose-950/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-rose-600 dark:text-rose-300">
                                        Today&apos;s Celebration
                                    </span>
                                </div>
                                <h2 className="text-lg sm:text-xl font-serif font-bold tracking-tight text-slate-800 dark:text-rose-100">
                                    Happy Birthday!
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {stats.today_birthdays.length === 1
                                        ? "Wishing a wonderful year filled with joy & success."
                                        : `Celebrating ${stats.today_birthdays.length} wonderful team members today.`}
                                </p>
                            </div>
                        </div>

                        {/* Employee celebration card(s) */}
                        <div
                            className={cn(
                                "grid gap-3",
                                stats.today_birthdays.length === 1
                                    ? "grid-cols-1 md:min-w-[300px] md:max-w-[380px] flex-1"
                                    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                            )}
                        >
                            {stats.today_birthdays.map((b) => (
                                <div
                                    key={b.employee_id}
                                    className="group relative flex items-center gap-3.5 rounded-xl border border-rose-200/70 bg-white/90 dark:bg-slate-900/80 px-4 py-3 shadow-xs backdrop-blur-sm transition-all hover:border-rose-300 hover:shadow-sm"
                                >
                                    <div className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-rose-100 via-pink-50 to-amber-100 dark:from-rose-900/50 dark:to-amber-900/40 ring-2 ring-white dark:ring-slate-800 text-sm font-bold text-rose-700 dark:text-rose-200 shadow-xs">
                                        <span>
                                            {(b.name || "?")
                                                .trim()
                                                .split(/\s+/)
                                                .slice(0, 2)
                                                .map((p) => p[0]?.toUpperCase() || "")
                                                .join("")}
                                        </span>
                                        {b.profile_image_url && (
                                            <img
                                                src={resolveFileUrl(b.profile_image_url)}
                                                alt={b.name}
                                                className="absolute inset-0 h-full w-full object-cover"
                                                onError={(e) => {
                                                    e.currentTarget.style.display = "none";
                                                }}
                                            />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                                                {b.name}
                                            </p>
                                            {b.employee_code && (
                                                <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                                                    {b.employee_code}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                            <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-300">
                                                <span>🎈</span> {b.birthday_label}
                                            </span>
                                            {b.designation && (
                                                <>
                                                    <span className="text-slate-300 dark:text-slate-600">•</span>
                                                    <span className="text-slate-500 dark:text-slate-400 truncate">
                                                        {b.designation}
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* ─── Month & Year Selector Bar (To view previous months) ─── */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-card p-4 rounded-xl border border-border shadow-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-foreground uppercase tracking-wider">
                        <Calendar className="h-4 w-4 text-primary" />
                        <span>Select Period:</span>
                    </div>

                    <select
                        value={effectiveDay}
                        onChange={(e) => setSelectedDay(Number(e.target.value))}
                        className="h-8.5 rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary"
                        title="Select specific date or All Days"
                    >
                        <option value={0}>All Days ({monthName.slice(0, 3)})</option>
                        {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => {
                            const isTodayOpt = isCurrentMonth && d === today.getDate();
                            const isYesterdayOpt = isYesterdayMonth && d === yesterday.getDate();
                            return (
                                <option key={d} value={d}>
                                    {String(d).padStart(2, "0")}{isTodayOpt ? " (Today)" : isYesterdayOpt ? " (Yesterday)" : ""}
                                </option>
                            );
                        })}
                    </select>

                    <select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(Number(e.target.value))}
                        className="h-8.5 rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary"
                    >
                        {MONTH_NAMES.map((name, idx) => (
                            <option key={name} value={idx + 1}>
                                {name}
                            </option>
                        ))}
                    </select>

                    <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        className="h-8.5 rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary"
                    >
                        {Array.from({ length: Math.max(2026, today.getFullYear()) - 2026 + 1 }, (_, i) => 2026 + i).map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>

                    {!isYesterdaySelected && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setSelectedDay(yesterday.getDate());
                                setSelectedMonth(yesterday.getMonth() + 1);
                                setSelectedYear(yesterday.getFullYear());
                            }}
                            className="h-8 text-xs text-primary hover:bg-primary/10"
                        >
                            Reset to Yesterday
                        </Button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground mr-1">
                        Viewing: <b className="text-foreground">{selectedDateLabel}</b>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-3 py-1 text-xs font-bold border border-blue-300">
                        <Clock className="h-3.5 w-3.5 text-blue-600" />
                        Attendance: Auto-locks after 48 hrs
                    </span>
                </div>
            </div>

            {/* Summary KPI Cards — 6 cards in one row on desktop */}
            <section className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
                <StatCard
                    compact
                    icon={Users}
                    label="Total Employees"
                    value={isLoading ? "—" : (stats?.total_employees ?? 0)}
                    detail="Registered staff"
                    iconBg="bg-blue-50"
                    accent="text-blue-700"
                />
                <StatCard
                    compact
                    icon={UserCheck}
                    label="Active Employees"
                    value={isLoading ? "—" : (stats?.active_employees ?? 0)}
                    detail="Eligible for payroll"
                    iconBg="bg-emerald-50"
                    accent="text-emerald-700"
                />
                <StatCard
                    compact
                    icon={CalendarCheck}
                    label={isTodaySelected ? "Present Today" : isDaySelected ? `Present (${selectedDateLabel})` : `Present (${monthName.slice(0, 3)})`}
                    value={isLoading ? "—" : (isDaySelected ? (stats?.present_today ?? 0) : (stats?.employees_present_in_month ?? 0))}
                    detail="Click for details"
                    iconBg="bg-teal-50"
                    accent="text-teal-700"
                    onClick={() => { setDetailSearch(""); setDetailType("present"); }}
                />
                <StatCard
                    compact
                    icon={CalendarX}
                    label={isTodaySelected ? "Leave / Absent Today" : isDaySelected ? `Leave / Absent (${selectedDateLabel})` : `Leave / Absent (${monthName.slice(0, 3)})`}
                    value={isLoading ? "—" : (isDaySelected ? (stats?.on_leave_today ?? 0) : (stats?.employees_on_leave_in_month ?? 0))}
                    detail="Click for details"
                    iconBg="bg-amber-50"
                    accent="text-amber-700"
                    onClick={() => { setDetailSearch(""); setDetailType("leave"); }}
                />
                <StatCard
                    compact
                    icon={ShieldCheck}
                    label="PF Details"
                    value={isLoading ? "—" : (stats?.pf_count ?? 0)}
                    detail={`${stats?.pf_applicable_count ?? 0} applicable (Click)`}
                    iconBg="bg-indigo-50"
                    accent="text-indigo-700"
                    onClick={() => { setStatDetailSearch(""); setStatDetailModal("pf"); }}
                />
                <StatCard
                    compact
                    icon={HeartPulse}
                    label="ESI Details"
                    value={isLoading ? "—" : (stats?.esi_count ?? 0)}
                    detail={`${stats?.esi_applicable_count ?? 0} applicable (Click)`}
                    iconBg="bg-rose-50"
                    accent="text-rose-700"
                    onClick={() => { setStatDetailSearch(""); setStatDetailModal("esi"); }}
                />
            </section>

            {/* Salary KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-3">
                <StatCard
                    icon={IndianRupee}
                    label={`${monthName} Total Salary`}
                    value={isLoading ? "—" : formatCurrency(stats?.monthly_salary_total)}
                    detail={stats?.salaries_count ? `${stats.salaries_count} employees processed` : "No salaries generated yet"}
                    iconBg="bg-blue-50"
                    accent="text-[#183260]"
                />
                <StatCard
                    icon={CheckCircle2}
                    label={`${monthName} Salary Paid`}
                    value={isLoading ? "—" : formatCurrency(stats?.salary_paid)}
                    detail="Transferred / Marked Paid"
                    iconBg="bg-emerald-50"
                    accent="text-emerald-700"
                />
                <StatCard
                    icon={Clock}
                    label={`${monthName} Salary Pending`}
                    value={isLoading ? "—" : formatCurrency(stats?.salary_pending)}
                    detail="Pending approval / payment"
                    iconBg="bg-amber-50"
                    accent="text-amber-700"
                />
            </section>

            {/* ─── Monthly Records & History ─── */}
            <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                <div className="border-b border-border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-muted/30">
                    <div>
                        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                            <History className="h-4 w-4 text-primary" />
                            Monthly History & Past Records
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Overview of all past and current months with recorded attendance and salary payouts
                        </p>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                        <thead>
                            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[10px] font-bold uppercase tracking-wider select-none border-b border-slate-300 dark:border-slate-700">
                                <th className="p-3 pl-4">Month & Year</th>
                                <th className="p-3 text-center">Attendance Status</th>
                                <th className="p-3 text-center">Employees</th>
                                <th className="p-3 text-right">Total Payout</th>
                                <th className="p-3 text-right">Paid</th>
                                <th className="p-3 text-right">Pending</th>
                                <th className="p-3 pr-4 text-center">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {(!stats?.monthly_history || stats.monthly_history.length === 0) ? (
                                <tr>
                                    <td colSpan={7} className="p-6 text-center text-muted-foreground">
                                        No monthly history recorded yet.
                                    </td>
                                </tr>
                            ) : (
                                stats.monthly_history.map((h) => {
                                    const isSelected = h.month === selectedMonth && h.year === selectedYear;
                                    return (
                                        <tr
                                            key={`${h.year}-${h.month}`}
                                            className={cn(
                                                "transition hover:bg-muted/30",
                                                isSelected && "bg-primary/5 font-semibold"
                                            )}
                                        >
                                            <td className="p-3 pl-4 font-bold text-foreground flex items-center gap-2">
                                                <span>{h.month_name} {h.year}</span>
                                                {isSelected && (
                                                    <span className="text-[9px] font-bold text-primary bg-primary/10 px-1.5 py-0.2 rounded">
                                                        Selected
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-3 text-center">
                                                {h.is_attendance_closed ? (
                                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200">
                                                        <Lock className="h-3 w-3" /> Closed
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200">
                                                        <Clock className="h-3 w-3" /> Open
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-3 text-center text-muted-foreground">
                                                {h.salaries_count > 0 ? `${h.salaries_count} staff` : "—"}
                                            </td>
                                            <td className="p-3 text-right font-extrabold text-foreground">
                                                {h.total_payout > 0 ? `₹${Number(h.total_payout).toLocaleString("en-IN")}` : "₹0"}
                                            </td>
                                            <td className="p-3 text-right font-semibold text-emerald-700">
                                                {h.salary_paid > 0 ? `₹${Number(h.salary_paid).toLocaleString("en-IN")}` : "₹0"}
                                            </td>
                                            <td className="p-3 text-right font-semibold text-amber-700">
                                                {h.salary_pending > 0 ? `₹${Number(h.salary_pending).toLocaleString("en-IN")}` : "₹0"}
                                            </td>
                                            <td className="p-3 pr-4 text-center">
                                                <Button
                                                    size="sm"
                                                    variant={isSelected ? "secondary" : "outline"}
                                                    onClick={() => {
                                                        setSelectedMonth(h.month);
                                                        setSelectedYear(h.year);
                                                    }}
                                                    className="h-7 text-xs px-2.5 font-semibold"
                                                >
                                                    {isSelected ? "Current View" : "View Month"}
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Attendance Details Dialog */}
            <Dialog open={!!detailType} onOpenChange={(open) => !open && setDetailType(null)}>
                <DialogContent className="max-w-5xl max-h-[85vh] flex flex-col">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            {detailType === "present" ? (
                                <>
                                    <CalendarCheck className="h-5 w-5 text-teal-600" />
                                    {isTodaySelected ? "Present Today" : isDaySelected ? `Present on ${selectedDateLabel}` : `Present in ${monthName} ${selectedYear}`}
                                </>
                            ) : (
                                <>
                                    <CalendarX className="h-5 w-5 text-amber-600" />
                                    {isTodaySelected ? "Leave / Absent Today" : isDaySelected ? `Leave / Absent on ${selectedDateLabel}` : `Leave / Absent in ${monthName} ${selectedYear}`}
                                </>
                            )}
                        </DialogTitle>
                    </DialogHeader>

                    {(() => {
                        const rawList = detailType === "present" ? (stats?.present_details || []) : (stats?.leave_details || []);
                        const q = detailSearch.trim().toLowerCase();
                        const filtered = q
                            ? rawList.filter((r) =>
                                (r.name || "").toLowerCase().includes(q) ||
                                (r.employee_code || "").toLowerCase().includes(q) ||
                                (r.group_name || "").toLowerCase().includes(q) ||
                                (r.location || "").toLowerCase().includes(q)
                            )
                            : rawList;

                        return (
                            <div className="space-y-3 flex-1 min-h-0 flex flex-col">
                                {detailType === "present" && stats?.month_summary && (
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2">
                                            <div className="text-[10px] uppercase font-semibold text-muted-foreground">Total Days ({monthName})</div>
                                            <div className="text-lg font-bold text-foreground">{stats.month_summary.days_in_month}</div>
                                        </div>
                                        <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3 py-2">
                                            <div className="text-[10px] uppercase font-semibold text-teal-700 dark:text-teal-300">Expected Present Days</div>
                                            <div className="text-lg font-bold text-teal-800 dark:text-teal-200">{stats.month_summary.expected_working_days}</div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2">
                                            <div className="text-[10px] uppercase font-semibold text-muted-foreground">Week Offs (Sundays)</div>
                                            <div className="text-lg font-bold text-foreground">{stats.month_summary.week_offs}</div>
                                        </div>
                                        <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-3 py-2">
                                            <div className="text-[10px] uppercase font-semibold text-indigo-700 dark:text-indigo-300">Holidays in {monthName}</div>
                                            <div className="text-lg font-bold text-indigo-800 dark:text-indigo-200">{stats.month_summary.holidays}</div>
                                        </div>
                                    </div>
                                )}
                                <div className="flex items-center justify-between gap-3">
                                    <div className="relative flex-1 max-w-xs">
                                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                        <Input
                                            value={detailSearch}
                                            onChange={(e) => setDetailSearch(e.target.value)}
                                            placeholder="Search name, code, group..."
                                            className="pl-8 h-8 text-xs"
                                        />
                                    </div>
                                    <span className="text-xs text-muted-foreground font-medium">
                                        Showing {filtered.length} of {rawList.length} employee(s)
                                    </span>
                                </div>

                                <div className="overflow-y-auto border border-border rounded-lg flex-1">
                                    <table className="w-full text-xs text-left border-collapse">
                                        <thead className="bg-muted/60 sticky top-0 border-b border-border text-[11px] uppercase text-muted-foreground">
                                            <tr>
                                                <th className="p-2.5">S.No</th>
                                                <th className="p-2.5">Code</th>
                                                <th className="p-2.5">Name</th>
                                                <th className="p-2.5">Group Name</th>
                                                <th className="p-2.5">Location</th>
                                                <th className="p-2.5">Designation</th>
                                                {isDaySelected ? (
                                                    <th className="p-2.5 text-center">Status</th>
                                                ) : detailType === "present" ? (
                                                    <>
                                                        <th className="p-2.5 text-center">Present</th>
                                                        <th className="p-2.5 text-center">Week Off</th>
                                                        <th className="p-2.5 text-center">Holidays</th>
                                                        <th className="p-2.5 text-center">Comp. Leave</th>
                                                    </>
                                                ) : (
                                                    <>
                                                        <th className="p-2.5 text-center">Absent</th>
                                                        <th className="p-2.5 text-center">Half Day (Ded.)</th>
                                                        <th className="p-2.5 text-center">Half Day (No Ded.)</th>
                                                        <th className="p-2.5 text-center">Paid Leave</th>
                                                        <th className="p-2.5 text-center">Unpaid Leave</th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                            {filtered.length === 0 ? (
                                                <tr>
                                                    <td colSpan={11} className="p-6 text-center text-muted-foreground">
                                                        No records found
                                                    </td>
                                                </tr>
                                            ) : (
                                                filtered.map((emp, idx) => (
                                                    <tr key={emp.employee_id} className="hover:bg-muted/30">
                                                        <td className="p-2.5 text-muted-foreground">{idx + 1}</td>
                                                        <td className="p-2.5 font-mono font-semibold text-primary">{emp.employee_code}</td>
                                                        <td className="p-2.5 font-medium">{emp.name}</td>
                                                        <td className="p-2.5">{emp.group_name}</td>
                                                        <td className="p-2.5 text-muted-foreground">{emp.location}</td>
                                                        <td className="p-2.5 text-muted-foreground">{emp.designation}</td>
                                                        {isDaySelected ? (
                                                            <td className="p-2.5 text-center font-semibold">{emp.status}</td>
                                                        ) : detailType === "present" ? (
                                                            <>
                                                                <td className="p-2.5 text-center font-bold text-teal-700">{emp.present_days ?? emp.days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-slate-700 dark:text-slate-300">{emp.wo_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-indigo-700 dark:text-indigo-400">{emp.hol_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-cyan-700 dark:text-cyan-400">{emp.cl_days ?? 0}</td>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <td className="p-2.5 text-center font-bold text-red-600">{emp.absent_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-amber-700">{emp.half_ded_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-lime-700 dark:text-lime-400">{emp.half_noded_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-blue-700 dark:text-blue-400">{emp.pl_days ?? 0}</td>
                                                                <td className="p-2.5 text-center font-semibold text-orange-700 dark:text-orange-400">{emp.ul_days ?? 0}</td>
                                                            </>
                                                        )}
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* PF / ESI Quick Details Dialog — shows who has PF or ESI filled right on the Dashboard */}
            <Dialog open={Boolean(statDetailModal)} onOpenChange={(open) => !open && setStatDetailModal(null)}>
                <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
                    <DialogHeader>
                        <DialogTitle className="flex items-center justify-between gap-3 pr-6">
                            <span className="flex items-center gap-2">
                                {statDetailModal === "pf" ? (
                                    <>
                                        <ShieldCheck className="h-5 w-5 text-indigo-600" />
                                        PF Details — Registered Employees
                                    </>
                                ) : (
                                    <>
                                        <HeartPulse className="h-5 w-5 text-rose-600" />
                                        ESI Details — Registered Employees
                                    </>
                                )}
                            </span>
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-xs h-8"
                                onClick={() => {
                                    const target = statDetailModal === "pf" ? "/hr/pf-details" : "/hr/esi-details";
                                    setStatDetailModal(null);
                                    navigate(target, { state: { from: "/hr" } });
                                }}
                            >
                                Open Full Page
                            </Button>
                        </DialogTitle>
                    </DialogHeader>

                    {(() => {
                        const isPF = statDetailModal === "pf";
                        const raw = statDetailData?.items || [];
                        const q = statDetailSearch.trim().toLowerCase();
                        const rows = q
                            ? raw.filter((r) =>
                                  [r.employee_name, r.employee_code, r.uan_number, r.ip_number]
                                      .filter(Boolean)
                                      .some((v) => String(v).toLowerCase().includes(q))
                              )
                            : raw;

                        return (
                            <div className="space-y-3 overflow-hidden flex flex-col">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="relative flex-1 min-w-[220px]">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            value={statDetailSearch}
                                            onChange={(e) => setStatDetailSearch(e.target.value)}
                                            placeholder={isPF ? "Search by Name, Emp Code or UAN..." : "Search by Name, Emp Code, IP or UAN..."}
                                            className="pl-9 h-9 text-xs"
                                        />
                                    </div>
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        Showing <b className="text-foreground">{rows.length}</b> of <b className="text-foreground">{raw.length}</b> filled
                                    </span>
                                </div>

                                <div className="overflow-auto rounded-lg border border-border max-h-[55vh]">
                                    <table className="w-full text-xs">
                                        <thead className="bg-muted/60 sticky top-0 text-[11px] uppercase text-muted-foreground">
                                            <tr>
                                                <th className="p-2.5 text-left w-14">Sno.</th>
                                                {!isPF && <th className="p-2.5 text-left">IP Number</th>}
                                                <th className="p-2.5 text-left">UAN Number</th>
                                                <th className="p-2.5 text-left">Employee Name</th>
                                                <th className="p-2.5 text-left">Emp Code</th>
                                                <th className="p-2.5 text-left">DOB</th>
                                                <th className="p-2.5 text-left">Aadhaar (Masked)</th>
                                                <th className="p-2.5 text-center">{isPF ? "PF Applicable" : "ESI Applicable"}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {statDetailLoading ? (
                                                <tr>
                                                    <td colSpan={isPF ? 7 : 8} className="p-8 text-center text-muted-foreground">
                                                        Loading {isPF ? "PF" : "ESI"} details...
                                                    </td>
                                                </tr>
                                            ) : rows.length === 0 ? (
                                                <tr>
                                                    <td colSpan={isPF ? 7 : 8} className="p-8 text-center text-muted-foreground">
                                                        No {isPF ? "PF" : "ESI"} records filled yet.
                                                    </td>
                                                </tr>
                                            ) : (
                                                rows.map((r, i) => {
                                                    const applicable = isPF ? r.pf_applicable : r.esi_applicable;
                                                    return (
                                                        <tr key={r.id} className="hover:bg-muted/30">
                                                            <td className="p-2.5 text-muted-foreground">{i + 1}</td>
                                                            {!isPF && <td className="p-2.5 font-mono font-semibold">{r.ip_number || "—"}</td>}
                                                            <td className="p-2.5 font-mono">{r.uan_number || "—"}</td>
                                                            <td className="p-2.5 font-semibold text-foreground">{r.employee_name || "—"}</td>
                                                            <td className="p-2.5 text-muted-foreground">{r.employee_code || "—"}</td>
                                                            <td className="p-2.5 text-muted-foreground">
                                                                {r.date_of_birth
                                                                    ? new Date(r.date_of_birth).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                                                                    : "—"}
                                                            </td>
                                                            <td className="p-2.5 font-mono text-muted-foreground">{r.aadhaar_masked || "—"}</td>
                                                            <td className="p-2.5 text-center">
                                                                <span
                                                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                                        applicable
                                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                            : "bg-slate-100 text-slate-600 border-slate-200"
                                                                    }`}
                                                                >
                                                                    {applicable ? "Yes" : "No"}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* Super Admin Birthday Display Management Modal */}
            {isSuperAdmin && (
                <HRBirthdaySettingsModal open={birthdayModalOpen} onOpenChange={setBirthdayModalOpen} />
            )}
        </div>
    );
}
