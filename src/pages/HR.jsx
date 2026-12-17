import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import HRSidebar from "@/components/layout/HRSidebar";
import HRDepartmentSelect from "@/pages/HRDepartmentSelect";
import HRDashboard from "@/components/hr/HRDashboard";
import HREmployees from "@/components/hr/HREmployees";
import HRAttendance from "@/components/hr/HRAttendance";
import HRAttendanceReportPage from "@/components/hr/HRAttendanceReportPage";
import HRSalary from "@/components/hr/HRSalary";
import HRGroupManagement from "@/components/hr/HRGroupManagement";
import HRLocationManagement from "@/components/hr/HRLocationManagement";
import SystemBackup from "@/pages/SystemBackup";
import { Topbar } from "@/components/layout/Topbar";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import { useAuth } from "@/context/AuthContext";

export default function HR() {
    const [mobileOpen, setMobileOpen] = useState(false);
    const location = useLocation();
    const { user, applicationRole, activeHRDepartment, refreshUser } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("hr") === "admin");

    useEffect(() => {
        refreshUser();
    }, []);

    if (!activeHRDepartment) {
        return <HRDepartmentSelect />;
    }

    const deptLabel = activeHRDepartment === "site" ? "Site Department" : "Head Office Department";
    const deptPrefix = deptLabel;

    const path = location.pathname.split("/")[2] || "";
    let title = `${deptPrefix} Dashboard`;
    let subtitle = `${deptLabel} — Human Resource Management System`;

    if (path === "employees") {
        title = `${deptPrefix} Employee Details`;
        subtitle = "Staff profiles, KYC documents & banking records";
    } else if (path === "attendance") {
        title = `${deptPrefix} Attendance Management`;
        subtitle = "Monthly visual attendance register & verification";
    } else if (path === "attendance-report") {
        title = `${deptPrefix} Attendance Report`;
        subtitle = "Month-wise & full year-wise attendance summary";
    } else if (path === "salary") {
        title = `${deptPrefix} Salary Management`;
        subtitle = "Payroll calculation, payment records & salary slips";
    } else if (path === "groups") {
        title = `${deptPrefix} Group Name Management`;
        subtitle = "Admin management for employee Group Names";
    } else if (path === "locations") {
        title = `${deptPrefix} Location Management`;
        subtitle = "Admin management for employee Locations";
    } else if (path === "system-backup") {
        title = `${deptPrefix} Backup & Restore`;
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
                    <ErrorBoundary>
                        <Routes>
                            <Route index element={<HRDashboard />} />
                            <Route path="dashboard" element={<HRDashboard />} />
                            <Route path="employees" element={isAdmin ? <HREmployees /> : <Navigate to="/hr" replace />} />
                            <Route path="attendance" element={<HRAttendance />} />
                            <Route path="attendance-report" element={isAdmin ? <HRAttendanceReportPage /> : <Navigate to="/hr" replace />} />
                            <Route path="salary" element={isAdmin ? <HRSalary /> : <Navigate to="/hr" replace />} />
                            <Route path="groups" element={isAdmin ? <HRGroupManagement /> : <Navigate to="/hr" replace />} />
                            <Route path="locations" element={isAdmin ? <HRLocationManagement /> : <Navigate to="/hr" replace />} />
                            <Route path="system-backup" element={isAdmin ? <SystemBackup workspace="HR" /> : <Navigate to="/hr" replace />} />
                            <Route path="*" element={<Navigate to="" replace />} />
                        </Routes>
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    );
}
