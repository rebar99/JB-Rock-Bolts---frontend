import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import HRSidebar from "@/components/layout/HRSidebar";
import HRDashboard from "@/components/hr/HRDashboard";
import HREmployees from "@/components/hr/HREmployees";
import HRAttendance from "@/components/hr/HRAttendance";
import HRAttendanceReportPage from "@/components/hr/HRAttendanceReportPage";
import HRSalary from "@/components/hr/HRSalary";
import HRGroupManagement from "@/components/hr/HRGroupManagement";
import HRLocationManagement from "@/components/hr/HRLocationManagement";
import { HRPFDetailsPage, HRESIDetailsPage } from "@/components/hr/HRPFESISummaryPage";
import HRAttendanceApprovalBanner from "@/components/hr/HRAttendanceApprovalBanner";
import SystemBackup from "@/pages/SystemBackup";
import { Topbar } from "@/components/layout/Topbar";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import { useAuth } from "@/context/AuthContext";
import { fetchHRCategories } from "@/lib/api";

export default function HR() {
    const [mobileOpen, setMobileOpen] = useState(false);
    const location = useLocation();
    const { user, applicationRole, activeHRDepartment, refreshUser } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("hr") === "admin");

    useEffect(() => {
        refreshUser();
    }, []);

    const { data: categories = [] } = useQuery({
        queryKey: ["hr-categories"],
        queryFn: fetchHRCategories,
        staleTime: 60_000,
    });

    const isAll = activeHRDepartment === "all";
    const activeCat = categories.find((c) => c.code === activeHRDepartment);
    const deptLabel = isAll
        ? "All Categories"
        : (activeCat?.name || (activeHRDepartment === "site" ? "Site Employee" : "Rebar Employee"));

    const path = location.pathname.split("/")[2] || "";
    let title = "HR Department Dashboard";
    let subtitle = "Human Resource Management System";

    if (path === "employees") {
        title = isAll ? "Total Employee Details" : `${deptLabel} — Employee Details`;
        subtitle = "Staff profiles, KYC documents & banking records";
    } else if (path === "attendance") {
        title = isAll ? "Total Attendance Employee" : `${deptLabel} — Attendance Management`;
        subtitle = "Monthly visual attendance register & verification";
    } else if (path === "attendance-report") {
        title = isAll ? "Total Leave Management Report" : `${deptLabel} — Leave Management Report`;
        subtitle = "Month-wise & full year-wise attendance summary";
    } else if (path === "salary") {
        title = isAll ? "Total Salary Management" : `${deptLabel} — Salary Management`;
        subtitle = "Payroll calculation, payment records & salary slips";
    } else if (path === "groups") {
        title = `${deptLabel} — Group Name Management`;
        subtitle = "Admin management for employee Group Names";
    } else if (path === "locations") {
        title = `${deptLabel} — Location Management`;
        subtitle = "Admin management for employee Locations";
    } else if (path === "pf-details") {
        title = "PF Details Summary";
        subtitle = "Provident Fund registered employees, UAN & applicability";
    } else if (path === "esi-details") {
        title = "ESI Details Summary";
        subtitle = "Employee State Insurance registered employees, IP numbers & applicability";
    } else if (path === "system-backup") {
        title = "HR Department Backup & Restore";
        subtitle = "Export, merge or restore HR data safely";
    }

    return (
        <div className="min-h-screen bg-background lg:flex">
            {/* Sidebar */}
            <HRSidebar />

            {/* Main Content Area - Full width matching Store and Marketing */}
            <div className="min-w-0 flex-1 flex flex-col">
                <Topbar
                    title={title}
                    subtitle={subtitle}
                    searchPlaceholder="Search employees, designations, records..."
                    onMenu={() => setMobileOpen(true)}
                />

                <main className="flex-1 p-4 sm:p-6 w-full">
                    <HRAttendanceApprovalBanner />
                    <ErrorBoundary>
                        <Routes>
                            <Route index element={<HRDashboard />} />
                            <Route path="dashboard" element={<HRDashboard />} />
                            <Route path="employees" element={isAdmin ? <HREmployees key={activeHRDepartment} /> : <Navigate to="/hr" replace />} />
                            <Route path="attendance" element={<HRAttendance key={activeHRDepartment} />} />
                            <Route path="attendance-report" element={isAdmin ? <HRAttendanceReportPage key={activeHRDepartment} /> : <Navigate to="/hr" replace />} />
                            <Route path="salary" element={isAdmin ? <HRSalary key={activeHRDepartment} /> : <Navigate to="/hr" replace />} />
                            <Route path="groups" element={isAdmin ? <HRGroupManagement key={activeHRDepartment} /> : <Navigate to="/hr" replace />} />
                            <Route path="locations" element={isAdmin ? <HRLocationManagement key={activeHRDepartment} /> : <Navigate to="/hr" replace />} />
                            <Route path="pf-details" element={<HRPFDetailsPage key={`pf-${activeHRDepartment}`} />} />
                            <Route path="esi-details" element={<HRESIDetailsPage key={`esi-${activeHRDepartment}`} />} />
                            <Route path="system-backup" element={isAdmin ? <SystemBackup workspace="HR" /> : <Navigate to="/hr" replace />} />
                            <Route path="*" element={<Navigate to="" replace />} />
                        </Routes>
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    );
}
