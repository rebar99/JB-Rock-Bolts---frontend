import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    exportMPReportExcel,
    fetchMPHREmployees,
    fetchMPMachines,
    fetchMPReport,
    fetchMPShifts,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Printer } from "lucide-react";

const REPORT_TYPES = [
    { key: "raw_material", label: "1. Raw Material Received Report" },
    { key: "cutting", label: "2. Cutting Production Report" },
    { key: "threading", label: "3. Threading Production Report" },
    { key: "cnc", label: "4. CNC Production Report" },
    { key: "painting", label: "5. Painting Report" },
    { key: "machine", label: "6. Machine-wise Production Report" },
    { key: "shift", label: "7. Shift-wise Production Report" },
    { key: "employee", label: "8. Employee-wise Production Report" },
    { key: "rejection", label: "9. Rejection Report" },
    { key: "wastage", label: "10. Wastage Report" },
    { key: "ready_dispatch", label: "11. Ready for Dispatch Report" },
    { key: "dispatch", label: "12. Dispatch Report" },
    { key: "finished_goods", label: "13. Finished Goods Stock Report" },
];

export default function MicropileReports() {
    const [reportType, setReportType] = useState("raw_material");
    const [filters, setFilters] = useState({
        date_from: "",
        date_to: "",
        machine_id: "",
        employee_id: "",
        shift_id: "",
        pipe_size: "",
    });

    const { data: machines = [] } = useQuery({ queryKey: ["mp-machines"], queryFn: () => fetchMPMachines() });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["mp-hr-emps"], queryFn: fetchMPHREmployees });
    const { data: shifts = [] } = useQuery({ queryKey: ["mp-shifts"], queryFn: fetchMPShifts });

    const cleanParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ""));
    const { data: report, isLoading, isError, error } = useQuery({
        queryKey: ["mp-report", reportType, cleanParams],
        queryFn: () => fetchMPReport(reportType, cleanParams),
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
                    <Button size="sm" onClick={() => exportMPReportExcel(reportType, cleanParams)}>
                        <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Export Excel
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl border bg-slate-50 p-3 sm:grid-cols-6 text-xs">
                <input type="date" value={filters.date_from} onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))} className="h-8 rounded border bg-white px-2" title="From Date" />
                <input type="date" value={filters.date_to} onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))} className="h-8 rounded border bg-white px-2" title="To Date" />
                <select value={filters.machine_id} onChange={(e) => setFilters((f) => ({ ...f, machine_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Machines</option>
                    {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                </select>
                <select value={filters.employee_id} onChange={(e) => setFilters((f) => ({ ...f, employee_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Employees</option>
                    {hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
                <select value={filters.shift_id} onChange={(e) => setFilters((f) => ({ ...f, shift_id: e.target.value }))} className="h-8 rounded border bg-white px-2">
                    <option value="">All Shifts</option>
                    {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                </select>
                <input value={filters.pipe_size} onChange={(e) => setFilters((f) => ({ ...f, pipe_size: e.target.value }))} placeholder="Pipe Size (e.g. 50)" className="h-8 rounded border bg-white px-2" />
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                {isLoading ? (
                    <div className="p-8 text-center text-xs text-slate-500">Loading report…</div>
                ) : isError ? (
                    <div className="p-8 text-center text-xs text-rose-600">{error?.message || "Failed to load report."}</div>
                ) : (
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                {(report?.columns || []).map((c, i) => <th key={i} className="px-3 py-2.5 text-left whitespace-nowrap">{c}</th>)}
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {report?.rows?.length ? report.rows.map((r, ri) => (
                                <tr key={ri} className="hover:bg-slate-50">
                                    {r.map((cell, ci) => <td key={ci} className="px-3 py-2 whitespace-nowrap">{cell ?? "—"}</td>)}
                                </tr>
                            )) : (
                                <tr><td colSpan={(report?.columns || []).length || 1} className="p-8 text-center text-slate-400">No records found for the selected filters.</td></tr>
                            )}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
