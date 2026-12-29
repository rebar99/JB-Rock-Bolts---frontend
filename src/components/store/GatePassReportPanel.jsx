import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { exportGatePassReportExcel, fetchGatePassReport } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Printer } from "lucide-react";
import { toast } from "sonner";

const REPORT_TYPES = [
    { key: "all", label: "All Gate Pass Report" },
    { key: "returnable", label: "Returnable Gate Pass Report" },
    { key: "non_returnable", label: "Non-Returnable Gate Pass Report" },
    { key: "pending_return", label: "Pending Material Return Report" },
    { key: "overdue", label: "Overdue Gate Pass Report" },
    { key: "closed", label: "Closed Gate Pass Report" },
];

const STATUS_BADGE = {
    "Issued / Return Pending": "bg-amber-100 text-amber-800 border-amber-200",
    "Partially Returned": "bg-blue-100 text-blue-800 border-blue-200",
    Overdue: "bg-rose-100 text-rose-800 border-rose-200",
    "Returned / Closed": "bg-emerald-100 text-emerald-800 border-emerald-200",
    Issued: "bg-slate-100 text-slate-800 border-slate-200",
    Closed: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export default function GatePassReportPanel() {
    const [reportType, setReportType] = useState("all");
    const [repFrom, setRepFrom] = useState("");
    const [repTo, setRepTo] = useState("");

    const { data: reportData, isFetching: loadingReport } = useQuery({
        queryKey: ["gp-report", reportType, repFrom, repTo],
        queryFn: () => fetchGatePassReport(reportType, { date_from: repFrom || undefined, date_to: repTo || undefined }),
    });

    const printReportTable = () => {
        if (!reportData) return;
        const rowsHtml = (reportData.rows || [])
            .map(
                (r) => `<tr>
                    <td>${r.gate_pass_no}</td>
                    <td>${r.gate_pass_date || ""}</td>
                    <td>${r.company_name || ""}</td>
                    <td>${r.gate_pass_type}</td>
                    <td>${r.material_summary || ""}</td>
                    <td style="text-align:right;">${r.total_qty}</td>
                    <td style="text-align:right;">${r.total_returned_qty}</td>
                    <td style="text-align:right;">${r.pending_qty}</td>
                    <td>${r.expected_return_date || "—"}</td>
                    <td>${r.actual_return_date || "—"}</td>
                    <td>${r.status}</td>
                </tr>`
            )
            .join("");
        const html = `<!doctype html><html><head><title>${reportData.title}</title>
            <style>@page{size:A4 landscape;margin:10mm;}body{font-family:Arial,sans-serif;font-size:11px;color:#0f172a;}h1,h2{margin:0 0 4px;}table{width:100%;border-collapse:collapse;margin-top:10px;}th,td{border:1px solid #cbd5e1;padding:5px 6px;}th{background:#1e293b;color:#fff;text-align:left;font-size:10px;}</style></head>
            <body><h1>Re-bar Couplers India Private Ltd.</h1><h2>${reportData.title}</h2>
            <p>Total Records: <strong>${reportData.count}</strong> | Total Qty: <strong>${reportData.total_qty}</strong> | Returned: <strong>${reportData.total_returned_qty}</strong> | Pending: <strong>${reportData.total_pending_qty}</strong></p>
            <table><thead><tr><th>Gate Pass No.</th><th>Date</th><th>Company</th><th>Type</th><th>Material</th><th>Qty</th><th>Returned</th><th>Pending</th><th>Exp. Return</th><th>Actual Return</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`;

        const oldFrame = document.getElementById("gp-report-print-iframe");
        if (oldFrame) oldFrame.remove();
        const iframe = document.createElement("iframe");
        iframe.id = "gp-report-print-iframe";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(() => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } finally {
                setTimeout(() => iframe.remove(), 1500);
            }
        }, 250);
    };

    return (
        <div className="space-y-4">
            <div className="rounded-xl border bg-white p-4 shadow-sm flex flex-wrap items-end justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-end gap-3">
                    <label className="space-y-1">
                        <span className="font-semibold text-slate-600 block">Report Type</span>
                        <select
                            value={reportType}
                            onChange={(e) => setReportType(e.target.value)}
                            className="h-9 rounded-md border px-2.5 bg-white min-w-[240px] font-medium"
                        >
                            {REPORT_TYPES.map((r) => (
                                <option key={r.key} value={r.key}>{r.label}</option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold text-slate-600 block">From Date</span>
                        <input type="date" value={repFrom} onChange={(e) => setRepFrom(e.target.value)} className="h-9 rounded-md border px-2 bg-white" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold text-slate-600 block">To Date</span>
                        <input type="date" value={repTo} onChange={(e) => setRepTo(e.target.value)} className="h-9 rounded-md border px-2 bg-white" />
                    </label>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                            exportGatePassReportExcel(reportType, { date_from: repFrom || undefined, date_to: repTo || undefined }).catch((e) =>
                                toast.error(e.message)
                            )
                        }
                    >
                        <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-emerald-700" /> Export Excel
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={printReportTable}>
                        <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / PDF
                    </Button>
                </div>
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-sm text-slate-900">{reportData?.title || "Gate Pass Status Report"}</span>
                    {reportData && (
                        <div className="flex flex-wrap gap-2">
                            <span className="rounded border bg-white px-2.5 py-0.5 font-semibold">Records: <strong>{reportData.count}</strong></span>
                            <span className="rounded border bg-white px-2.5 py-0.5 font-semibold">Total Qty: <strong>{reportData.total_qty}</strong></span>
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">Returned: <strong>{reportData.total_returned_qty}</strong></span>
                            <span className="rounded border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">Pending: <strong>{reportData.total_pending_qty}</strong></span>
                        </div>
                    )}
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[980px] text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b uppercase tracking-wider text-[11px]">
                            <tr>
                                <th className="px-3 py-2.5 text-center">Gate Pass No.</th>
                                <th className="px-3 py-2.5 text-center">Date</th>
                                <th className="px-3 py-2.5 text-center">Company</th>
                                <th className="px-3 py-2.5 text-center">Type</th>
                                <th className="px-3 py-2.5 text-center">Material</th>
                                <th className="px-3 py-2.5 text-center">Total Qty</th>
                                <th className="px-3 py-2.5 text-center">Returned</th>
                                <th className="px-3 py-2.5 text-center">Pending</th>
                                <th className="px-3 py-2.5 text-center">Exp. Return</th>
                                <th className="px-3 py-2.5 text-center">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {loadingReport ? (
                                <tr><td colSpan={10} className="p-8 text-center text-slate-400">Loading report...</td></tr>
                            ) : (reportData?.rows || []).length === 0 ? (
                                <tr><td colSpan={10} className="p-8 text-center text-slate-400">No records match this report.</td></tr>
                            ) : (
                                reportData.rows.map((r) => (
                                    <tr key={r.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 text-center font-bold whitespace-nowrap">{r.gate_pass_no}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">{r.gate_pass_date}</td>
                                        <td className="px-3 py-2.5 text-center">{r.company_name}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">{r.gate_pass_type}</td>
                                        <td className="px-3 py-2.5 text-center max-w-[200px] truncate" title={r.material_summary}>{r.material_summary || "—"}</td>
                                        <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{r.total_qty}</td>
                                        <td className="px-3 py-2.5 text-center text-emerald-700 font-semibold tabular-nums">{r.total_returned_qty}</td>
                                        <td className="px-3 py-2.5 text-center text-amber-700 font-semibold tabular-nums">{r.pending_qty}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">{r.expected_return_date || "—"}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status] || "bg-slate-100"}`}>
                                                {r.status}
                                            </span>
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
}
