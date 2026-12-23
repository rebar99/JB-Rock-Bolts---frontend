import { useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import SiteOperationSidebar from "@/components/layout/SiteOperationSidebar";
import { Topbar } from "@/components/layout/Topbar";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import SiteOperationDashboard from "@/components/site-operation/SiteOperationDashboard";
import DPRManagement from "@/components/site-operation/DPRManagement";
import ConsumableManagement from "@/components/site-operation/ConsumableManagement";
import SiteMasterSetup from "@/components/site-operation/SiteMasterSetup";
import { useAuth } from "@/context/AuthContext";

function getHeaderMeta(pathname) {
    if (pathname.includes("/dpr")) {
        return ["DPR Management", "Daily Production Reports, Multi-Shift Entries & Monthly Excel/PDF Reports"];
    }
    if (pathname.includes("/consumables")) {
        return ["Consumable Management", "Material Master, Inward, Store Issue, Consumption & Stock Report"];
    }
    if (pathname.includes("/setup")) {
        return ["Stations, Equipment & Access", "Manage Site Stations, Equipment, User Assignments & Audit Logs"];
    }
    return ["Site Operation Dashboard", "Project, Station & Equipment Production + Consumable Stock Overview"];
}

export default function SiteOperation() {
    const [mobileOpen, setMobileOpen] = useState(false);
    const location = useLocation();
    const { user, applicationRole } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("site_operation") === "admin");
    const [title, subtitle] = getHeaderMeta(location.pathname);

    return (
        <div className="min-h-screen bg-background lg:flex">
            <SiteOperationSidebar mobileOpen={mobileOpen} onOpenChange={setMobileOpen} />

            <div className="min-w-0 flex-1 flex flex-col">
                <Topbar
                    title={title}
                    subtitle={subtitle}
                    searchPlaceholder="Search site operations..."
                    onMenu={() => setMobileOpen(true)}
                />

                <main className="flex-1 p-4 sm:p-6 w-full">
                    <ErrorBoundary>
                        <Routes>
                            <Route index element={<SiteOperationDashboard />} />
                            <Route path="dashboard" element={<SiteOperationDashboard />} />
                            <Route path="dpr" element={<DPRManagement />} />
                            <Route path="consumables" element={<ConsumableManagement />} />
                            <Route path="setup" element={isAdmin ? <SiteMasterSetup /> : <Navigate to="/site-operation/dashboard" replace />} />
                            <Route path="*" element={<Navigate to="/site-operation/dashboard" replace />} />
                        </Routes>
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    );
}
