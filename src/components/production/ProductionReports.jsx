import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    exportProdReportExcel,
    fetchProdHREmployees,
    fetchProdMachines,
    fetchProdReport,
    fetchProdShifts,
    fetchProdSizes,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Printer } from "lucide-react";

const REPORT_TYPES = [
    { key: "daily", label: "1. Daily Production Report" },
    { key: "machine", label: "2. Machine-wise Production Report" },
    { key: "employee", label: "3. Employee-wise Production Report" },
    { key: "shift", label: "4. Shift-wise Production Report" },
    { key: "size", label: "5. Size-wise Production Report" },
    { key: "customer_order", label: "6. Customer Order-wise Production Report" },
    { key: "stock", label: "7. Stock-wise Production Report" },
    { key: "raw_material", label: "8. Raw Material Consumption Report" },
    { key: "rejection", label: "9. Rejection Report" },
    { key: "wastage", label: "10. Wastage Report" },
    { key: "quality", label: "11. Quality Inspection Report" },
    { key: "packing", label: "12. Packing Report" },
    { key: "downtime", label: "13. Machine Downtime Report" },
    { key: "finished_goods", label: "14. Finished Goods Report" },
];

export default function ProductionReports() {
    const [reportType, setReportType] = useState("daily");
    const [filters, setFilters] = useState({
        date_from: "",
        date_to: "",
        machine_id: "",
        employee_id: "",
        shift_id: "",
        product_size_id: "",
        production_type: "",
        customer_name: "",
        po_number: "",
    });

    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines() });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["prod-hr-emps"], queryFn: fetchProdHREmployees });
    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });
    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes"], queryFn: () => fetchProdSizes() });

    const cleanParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ""));
    const { data: report, isLoading, isError, error } = useQuery({
        queryKey: ["prod-report", reportType, cleanParams],
        queryFn: () => fetchProdReport(reportType, cleanParams),
    });

    const handlePrintPdf = () => {
        if (!report) return;
        const ths = (report.columns || []).map((c) => `<th>${c}</th>`).join("");
        const trs = (report.rows || []).map((r) => `<tr>${r.map((cell) => `<td>${cell ?? ""}</td>`).join("")}</tr>`).join("");
        const html = `<!doctype html><html><head><title>${report.title}</title>
            <style>body{font-family:Arial,sans-serif;font-size:11px;padding:16px}h2{margin:0 0 8px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left}th{background:#0f172a;color:#fff}</style>
            </head><body><h2>Rebar Couplers India Pvt. Ltd. — ${report.title}</h2>
            <table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
        const w = window.open("", "_blank");
        if (w) {
            w.document.write(html);
            w.document.close();
            w.focus();
            setTimeout(() => w.print(), 300);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900"
                >
                    {REPORT_TYPES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                </select>
                <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={handlePrintPdf}>
                        <Printer className="mr-1.5 h-4 w-4" /> Print / PDF
                    </Button>
                    <Button size="sm" onClick={() => exportProdReportExcel(reportType, cleanParams)}>
                        <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Export Excel
                    </Button>
                </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border bg-slate-50 p-3 sm:grid-cols-5 text-xs">
                <input type="date" value={filters.date_from} onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))} className="h-8 rounded border bg-white px-2" title="From Date" />
                <input type="date" value={filters.date_to} onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))} className="h-8 rounded border bg-white px-2" title="To Date" />
                <select value={filters.machine_id} onChange={(e) => setFilters((f) => ({ ...f, machine_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Machines</option>
                    {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                </select>
                <select value={filters.employee_id} onChange={(e) => setFilters((f) => ({ ...f, employee_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Employees</option>
                    {hrEmps.map((em) => <option key={em.id} value={em.id}>{em.name}</option>)}
                </select>
                <select value={filters.shift_id} onChange={(e) => setFilters((f) => ({ ...f, shift_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Shifts</option>
                    {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                </select>
                <select value={filters.product_size_id} onChange={(e) => setFilters((f) => ({ ...f, product_size_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Sizes</option>
                    {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                </select>
                <select value={filters.production_type} onChange={(e) => setFilters((f) => ({ ...f, production_type: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Types</option>
                    <option value="customer_order">Customer Order</option>
                    <option value="stock">Stock Production</option>
                </select>
                <input placeholder="Customer Name" value={filters.customer_name} onChange={(e) => setFilters((f) => ({ ...f, customer_name: e.target.value }))} className="h-8 rounded border bg-white px-2" />
                <input placeholder="PO Number" value={filters.po_number} onChange={(e) => setFilters((f) => ({ ...f, po_number: e.target.value }))} className="h-8 rounded border bg-white px-2" />
                <Button size="sm" variant="ghost" onClick={() => setFilters({ date_from: "", date_to: "", machine_id: "", employee_id: "", shift_id: "", product_size_id: "", production_type: "", customer_name: "", po_number: "" })}>
                    Clear Filters
                </Button>
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">
                    {report?.title || "Report"} ({report?.rows?.length || 0} rows)
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                {(report?.columns || []).map((c) => <th key={c} className="px-3 py-2.5 text-left whitespace-nowrap">{c}</th>)}
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {isLoading ? (
                                <tr><td colSpan={report?.columns?.length || 1} className="p-8 text-center text-slate-400">Loading report...</td></tr>
                            ) : isError ? (
                                <tr><td colSpan={report?.columns?.length || 1} className="p-8 text-center text-rose-600 font-medium">{error?.message || "Failed to load report."}</td></tr>
                            ) : report?.rows?.length ? (
                                report.rows.map((r, i) => (
                                    <tr key={i} className="hover:bg-slate-50">
                                        {r.map((cell, ci) => <td key={ci} className="px-3 py-2 whitespace-nowrap">{cell}</td>)}
                                    </tr>
                                ))
                            ) : (
                                <tr><td colSpan={report?.columns?.length || 1} className="p-8 text-center text-slate-400">No records match the selected filters.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
