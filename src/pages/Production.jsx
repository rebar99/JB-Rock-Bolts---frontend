import { useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ProductionSidebar from "@/components/layout/ProductionSidebar";
import { Topbar } from "@/components/layout/Topbar";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import ManufacturingDashboard from "@/components/production/ManufacturingDashboard";
import ProductionDashboard from "@/components/production/ProductionDashboard";
import MachineManagement from "@/components/production/MachineManagement";
import MachinePerformanceDetails from "@/components/production/MachinePerformanceDetails";
import ProductionEntry from "@/components/production/ProductionEntry";
import ShiftManagement from "@/components/production/ShiftManagement";
import QualityInspection from "@/components/production/QualityInspection";
import RejectionManagement from "@/components/production/RejectionManagement";
import PackingManagement from "@/components/production/PackingManagement";
import StockManagement from "@/components/production/StockManagement";
import ProductionReports from "@/components/production/ProductionReports";
import ProductionSettings from "@/components/production/ProductionSettings";
import SystemBackup from "@/pages/SystemBackup";
import { useAuth } from "@/context/AuthContext";
import MicropileDashboard from "@/components/production/micropile/MicropileDashboard";
import MicropileMachines from "@/components/production/micropile/MicropileMachines";
import MicropileEntry from "@/components/production/micropile/MicropileEntry";
import MicropileShifts from "@/components/production/micropile/MicropileShifts";
import MicropileReports from "@/components/production/micropile/MicropileReports";
import DCPDashboard from "@/components/production/dcp/DCPDashboard";
import DCPMachines from "@/components/production/dcp/DCPMachines";
import DCPEntry from "@/components/production/dcp/DCPEntry";
import DCPShifts from "@/components/production/dcp/DCPShifts";
import DCPReports from "@/components/production/dcp/DCPReports";

const COUPLER_TITLES = {
    "": ["Coupler — Production Dashboard", "Rebar Couplers India Pvt. Ltd. — Live Manufacturing Overview"],
    dashboard: ["Coupler — Production Dashboard", "Rebar Couplers India Pvt. Ltd. — Live Manufacturing Overview"],
    machines: ["Coupler — Machine Management", "Machines, Working Hours, Breakdown & Maintenance"],
    entry: ["Coupler — Production Entry", "Machine-wise Production: Cutting → Drilling → CNC → Punching"],
    shifts: ["Coupler — Shift Management", "Day & Night Shift Timings and HR Employee-Machine Assignments"],
    quality: ["Coupler — Quality Inspection", "Mandatory Size & Defect Checking before Punching"],
    rejections: ["Coupler — Rejection Management", "Rejected Pieces, Rework Approval & Scrap Tracking"],
    packing: ["Coupler — Packing Management", "Final Packing & Finished Goods Stock"],
    stock: ["Coupler — Stock Management", "Item-Wise Packed, Dispatched, Balance Ready Stock & Stage WIP"],
    reports: ["Coupler — Production Reports", "14 Manufacturing Reports with Filters, Excel & PDF Export"],
    settings: ["Coupler — Production Settings", "Product Sizes, Categories, Permissions & Audit Logs"],
    "system-backup": ["Production Dept. Backup & Restore", "Export, merge or restore Production data safely"],
};

const MICROPILE_TITLES = {
    "": ["Micropile/Umbrellapipes — Production Dashboard", "Live Overview: Raw Pipe → Cutting → Threading → CNC → Painting → Dispatch"],
    machines: ["Micropile/Umbrellapipes — Machine Management", "Pipe Cutting / Grinder, Threading & CNC Machines + Maintenance"],
    entry: ["Micropile/Umbrellapipes — Production Entry", "Pipe Cutting → Threading → CNC → Painting → Final Dispatch"],
    shifts: ["Micropile/Umbrellapipes — Shift Management", "Day & Night Shift Timings and HR Employee-Machine Assignments"],
    stock: ["Micropile/Umbrellapipes — Stock Management", "Item-Wise Packed, Dispatched, Balance Ready Stock & Stage WIP"],
    reports: ["Micropile/Umbrellapipes — Production Reports", "13 Micropile/Umbrellapipes Reports with Filters, Excel & PDF Export"],
};

const SECTION_LABELS = {
    "": "Production Dashboard",
    machines: "Machine Management",
    entry: "Production Entry",
    shifts: "Shift Management",
    reports: "Production Reports",
};

const DCP_TITLES = {
    "": ["DCP Anchor — Production Dashboard", "Live Overview: Cutting → Chemical Wash → Zinc → Oven 1 → Epoxy → Oven 2 → Pipe Fill → Grout → Packing"],
    machines: ["DCP Anchor — Machine Management", "All 9 DCP Anchor Machine Categories + Downtime & Maintenance"],
    entry: ["DCP Anchor — Production Entry", "9-Stage Transactional Production Workflow with Auto Stage Transfers"],
    shifts: ["DCP Anchor — Shift Management", "Day & Night Shift Timings and HR Employee Assignments"],
    reports: ["DCP Anchor — Production Reports", "20 DCP Anchor Reports with Filters, Excel & PDF Export"],
};

function getHeaderMeta(pathname) {
    const parts = pathname.split("/").filter(Boolean); // ["production", ...]
    const second = parts[1] || "";
    const third = parts[2] || "";
    if (!second || second === "overview" || second === "dashboard") {
        return ["Manufacturing Dashboard", "Combined Live Overview — Coupler, Micropile/Umbrellapipes & DCP Anchor"];
    }
    if (second === "micropile") {
        return MICROPILE_TITLES[third] || MICROPILE_TITLES[""];
    }
    if (second === "dcp") {
        return DCP_TITLES[third] || DCP_TITLES[""];
    }
    return COUPLER_TITLES[second] || COUPLER_TITLES[""];
}

export default function Production() {
    const [mobileOpen, setMobileOpen] = useState(false);
    const location = useLocation();
    const { user, applicationRole } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("production") === "admin");
    const [title, subtitle] = getHeaderMeta(location.pathname);

    return (
        <div className="min-h-screen bg-background lg:flex">
            <ProductionSidebar mobileOpen={mobileOpen} onOpenChange={setMobileOpen} />

            <div className="min-w-0 flex-1 flex flex-col">
                <Topbar
                    title={title}
                    subtitle={subtitle}
                    searchPlaceholder="Search production records..."
                    onMenu={() => setMobileOpen(true)}
                />

                <main className="flex-1 p-4 sm:p-6 w-full">
                    <ErrorBoundary>
                        <Routes>
                            {/* Combined Manufacturing Dashboard (only dashboard — all 3 units) */}
                            <Route index element={<ManufacturingDashboard />} />
                            <Route path="overview" element={<ManufacturingDashboard />} />
                            <Route path="dashboard" element={<ManufacturingDashboard />} />

                            {/* Coupler workspace */}
                            <Route path="machines" element={<MachineManagement />} />
                            <Route path="machines/:machineId" element={<MachinePerformanceDetails />} />
                            <Route path="entry" element={<ProductionEntry />} />
                            <Route path="shifts" element={<ShiftManagement />} />
                            <Route path="quality" element={<QualityInspection />} />
                            <Route path="rejections" element={<RejectionManagement />} />
                            <Route path="packing" element={<PackingManagement />} />
                            <Route path="stock" element={<StockManagement unit="coupler" />} />
                            <Route path="reports" element={<ProductionReports />} />
                            <Route path="settings" element={<ProductionSettings />} />
                            <Route
                                path="system-backup"
                                element={isAdmin ? <SystemBackup workspace="Production" /> : <Navigate to="/production" replace />}
                            />

                            {/* Micropile (separate production workspace) */}
                            <Route path="micropile" element={<MicropileDashboard />} />
                            <Route path="micropile/machines" element={<MicropileMachines />} />
                            <Route path="micropile/machines/:machineId" element={<MachinePerformanceDetails workspace="micropile" />} />
                            <Route path="micropile/entry" element={<MicropileEntry />} />
                            <Route path="micropile/shifts" element={<MicropileShifts />} />
                            <Route path="micropile/stock" element={<StockManagement unit="micropile" />} />
                            <Route path="micropile/reports" element={<MicropileReports />} />

                            {/* DCP Anchor (separate complete production workspace) */}
                            <Route path="dcp" element={<DCPDashboard />} />
                            <Route path="dcp/machines" element={<DCPMachines />} />
                            <Route path="dcp/machines/:machineId" element={<MachinePerformanceDetails workspace="dcp" />} />
                            <Route path="dcp/entry" element={<DCPEntry />} />
                            <Route path="dcp/shifts" element={<DCPShifts />} />
                            <Route path="dcp/stock" element={<StockManagement unit="dcp" />} />
                            <Route path="dcp/reports" element={<DCPReports />} />

                            <Route path="*" element={<Navigate to="" replace />} />
                        </Routes>
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    );
}
