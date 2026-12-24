import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    Calendar,
    FileSpreadsheet,
    Pencil,
    Plus,
    Printer,
    Trash2,
    FileDown,
    Eye,
} from "lucide-react";
import { toast } from "sonner";
import { siteApi } from "@/lib/siteOperationApi";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/format";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";

const SIZES = ["16mm", "20mm", "25mm", "32mm", "40mm"];
const MONTHS = [
    { value: 1, label: "January" }, { value: 2, label: "February" }, { value: 3, label: "March" },
    { value: 4, label: "April" }, { value: 5, label: "May" }, { value: 6, label: "June" },
    { value: 7, label: "July" }, { value: 8, label: "August" }, { value: 9, label: "September" },
    { value: 10, label: "October" }, { value: 11, label: "November" }, { value: 12, label: "December" },
];

const pad2 = (n) => String(n).padStart(2, "0");

const getMonthBounds = (m, y) => {
    const dim = new Date(y, m, 0).getDate();
    return {
        minDate: `${y}-${pad2(m)}-01`,
        maxDate: `${y}-${pad2(m)}-${pad2(dim)}`,
        daysInMonth: dim,
    };
};

const defaultDateForMonth = (m, y) => {
    const today = new Date();
    if (today.getFullYear() === Number(y) && today.getMonth() + 1 === Number(m)) {
        return `${y}-${pad2(m)}-${pad2(today.getDate())}`;
    }
    return `${y}-${pad2(m)}-01`;
};

const fmtShortDate = (iso) => {
    if (!iso || !iso.includes("-")) return iso || "";
    const [y, m, d] = iso.split("-");
    return `${d}-${m}-${y}`;
};

const emptyRow = (lineDate = "") => ({
    line_date: lineDate,
    size: "16mm",
    shift: "Day",
    a_type_qty: "",
    b_type_qty: "",
});

export default function DPRManagement() {
    const qc = useQueryClient();
    const now = new Date();

    // Filters
    const [clientId, setClientId] = useState("");
    const [projectId, setProjectId] = useState("");
    const [stationId, setStationId] = useState("");
    const [equipmentId, setEquipmentId] = useState("");
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());
    const [activeTab, setActiveTab] = useState("entries");
    const [downloadingExcel, setDownloadingExcel] = useState(false);
    const [sizeModalOpen, setSizeModalOpen] = useState(false);
    const [newSizeName, setNewSizeName] = useState("");

    // Add/Edit Modal
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState({
        client_name: "",
        project_name: "",
        station_name: "",
        dpr_month: now.getMonth() + 1,
        dpr_year: now.getFullYear(),
        remarks: "",
        lines: [emptyRow(defaultDateForMonth(now.getMonth() + 1, now.getFullYear()))],
    });

    // Delete confirmation
    const [deleteTarget, setDeleteTarget] = useState(null);

    const years = useMemo(() => {
        const y = now.getFullYear();
        return [y - 2, y - 1, y, y + 1];
    }, []);

    const { data: perms } = useQuery({
        queryKey: ["so-perms"],
        queryFn: siteApi.getPermissions,
    });

    const { data: sizes = SIZES } = useQuery({
        queryKey: ["so-dpr-sizes"],
        queryFn: siteApi.getDPRSizes,
    });

    const addSizeMut = useMutation({
        mutationFn: (name) => siteApi.addDPRSize(name),
        onSuccess: () => {
            toast.success("Size added.");
            setNewSizeName("");
            qc.invalidateQueries({ queryKey: ["so-dpr-sizes"] });
            qc.invalidateQueries({ queryKey: ["so-monthly-dpr"] });
        },
        onError: (e) => toast.error(e.message || "Failed to add size."),
    });

    const delSizeMut = useMutation({
        mutationFn: (name) => siteApi.deleteDPRSize(name),
        onSuccess: () => {
            toast.success("Size removed.");
            qc.invalidateQueries({ queryKey: ["so-dpr-sizes"] });
            qc.invalidateQueries({ queryKey: ["so-monthly-dpr"] });
        },
        onError: (e) => toast.error(e.message || "Failed to remove size."),
    });

    const { data: clients = [] } = useQuery({
        queryKey: ["so-clients"],
        queryFn: siteApi.getClients,
    });

    const { data: filterProjects = [] } = useQuery({
        queryKey: ["so-projects", clientId],
        queryFn: () => siteApi.getProjects(clientId || undefined),
    });

    const { data: filterStations = [] } = useQuery({
        queryKey: ["so-stations", projectId, clientId],
        queryFn: () => siteApi.getStations({ project_id: projectId || undefined, client_id: clientId || undefined }),
    });

    const { data: formProjects = [] } = useQuery({
        queryKey: ["so-projects", form.client_id],
        queryFn: () => siteApi.getProjects(form.client_id || undefined),
        enabled: modalOpen,
    });

    const { data: formStations = [] } = useQuery({
        queryKey: ["so-stations-form", form.project_id],
        queryFn: () => siteApi.getStations({ project_id: form.project_id || undefined, active_only: true }),
        enabled: modalOpen,
    });

    const { data: equipmentList = [] } = useQuery({
        queryKey: ["so-equipment"],
        queryFn: () => siteApi.getEquipment({ active_only: true }),
    });

    const { data: dprs = [], isLoading: loadingDprs } = useQuery({
        queryKey: ["so-dprs", clientId, projectId, stationId, equipmentId, month, year],
        queryFn: () =>
            siteApi.getDPRs({
                client_id: clientId || undefined,
                project_id: projectId || undefined,
                station_id: stationId || undefined,
                equipment_id: equipmentId || undefined,
                month,
                year,
            }),
    });

    const { data: monthlyReport, isLoading: loadingReport } = useQuery({
        queryKey: ["so-monthly-dpr", clientId, projectId, stationId, equipmentId, month, year],
        queryFn: () =>
            siteApi.getMonthlyDPR({
                client_id: clientId || undefined,
                project_id: projectId || undefined,
                station_id: stationId || undefined,
                equipment_id: equipmentId || undefined,
                month,
                year,
            }),
    });

    const saveMutation = useMutation({
        mutationFn: (payload) => (editingId ? siteApi.updateDPR(editingId, payload) : siteApi.createDPR(payload)),
        onSuccess: () => {
            toast.success(editingId ? "DPR updated successfully." : "DPR saved successfully.");
            setModalOpen(false);
            qc.invalidateQueries({ queryKey: ["so-dprs"] });
            qc.invalidateQueries({ queryKey: ["so-monthly-dpr"] });
            qc.invalidateQueries({ queryKey: ["so-dashboard"] });
            qc.invalidateQueries({ queryKey: ["so-clients"] });
            qc.invalidateQueries({ queryKey: ["so-projects"] });
            qc.invalidateQueries({ queryKey: ["so-stations"] });
            qc.invalidateQueries({ queryKey: ["so-equipment"] });
        },
        onError: (e) => toast.error(e.message || "Failed to save DPR."),
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => siteApi.deleteDPR(id),
        onSuccess: () => {
            toast.success("DPR deleted.");
            setDeleteTarget(null);
            qc.invalidateQueries({ queryKey: ["so-dprs"] });
            qc.invalidateQueries({ queryKey: ["so-monthly-dpr"] });
            qc.invalidateQueries({ queryKey: ["so-dashboard"] });
        },
        onError: (e) => toast.error(e.message || "Failed to delete DPR."),
    });

    const openAdd = () => {
        setEditingId(null);
        const selMonth = month || now.getMonth() + 1;
        const selYear = year || now.getFullYear();
        setForm({
            client_name: clients.find((c) => String(c.id) === String(clientId))?.name || "",
            project_name: filterProjects.find((p) => String(p.id) === String(projectId))?.name || "",
            station_name: filterStations.find((s) => String(s.id) === String(stationId))?.name || "",
            dpr_month: selMonth,
            dpr_year: selYear,
            remarks: "",
            lines: [emptyRow(defaultDateForMonth(selMonth, selYear))],
        });
        setModalOpen(true);
    };

    const openEdit = (entry) => {
        setEditingId(entry.id);
        const fallbackParts = (entry.dpr_date || "").split("-");
        const entryYear = entry.dpr_year || Number(fallbackParts[0]) || now.getFullYear();
        const entryMonth = entry.dpr_month || Number(fallbackParts[1]) || now.getMonth() + 1;
        setForm({
            client_name: entry.client_name || "",
            project_name: entry.project_name || "",
            station_name: entry.station_name || "",
            dpr_month: entryMonth,
            dpr_year: entryYear,
            remarks: entry.remarks || "",
            lines: entry.lines.map((ln) => ({
                line_date: ln.line_date || entry.dpr_date || defaultDateForMonth(entryMonth, entryYear),
                size: ln.size,
                shift: ln.shift,
                a_type_qty: String(ln.a_type_qty),
                b_type_qty: String(ln.b_type_qty),
            })),
        });
        setModalOpen(true);
    };

    const handlePeriodChange = (newMonth, newYear) => {
        const m = Number(newMonth);
        const y = Number(newYear);
        const { daysInMonth } = getMonthBounds(m, y);
        setForm((prev) => ({
            ...prev,
            dpr_month: m,
            dpr_year: y,
            lines: prev.lines.map((ln) => {
                if (!ln.line_date) return { ...ln, line_date: defaultDateForMonth(m, y) };
                const parts = ln.line_date.split("-");
                if (parts.length === 3 && Number(parts[0]) === y && Number(parts[1]) === m) {
                    return ln;
                }
                const origDay = Math.min(Number(parts[2]) || 1, daysInMonth);
                return { ...ln, line_date: `${y}-${pad2(m)}-${pad2(origDay)}` };
            }),
        }));
    };

    const updateLine = (idx, key, val) => {
        setForm((prev) => {
            const next = [...prev.lines];
            next[idx] = { ...next[idx], [key]: val };
            return { ...prev, lines: next };
        });
    };

    const addLine = () =>
        setForm((prev) => {
            const lastDate = prev.lines[prev.lines.length - 1]?.line_date || defaultDateForMonth(prev.dpr_month, prev.dpr_year);
            return { ...prev, lines: [...prev.lines, emptyRow(lastDate)] };
        });
    const removeLine = (idx) =>
        setForm((prev) => ({
            ...prev,
            lines: prev.lines.length > 1 ? prev.lines.filter((_, i) => i !== idx) : prev.lines,
        }));

    const formTotal = useMemo(
        () =>
            form.lines.reduce(
                (acc, ln) => acc + (parseFloat(ln.a_type_qty) || 0) + (parseFloat(ln.b_type_qty) || 0),
                0
            ),
        [form.lines]
    );

    const monthBounds = useMemo(
        () => getMonthBounds(form.dpr_month, form.dpr_year),
        [form.dpr_month, form.dpr_year]
    );

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.client_name.trim() || !form.project_name.trim() || !form.station_name.trim() || !form.dpr_month || !form.dpr_year) {
            toast.error("Please enter Client, Project, Station, Month, and Year.");
            return;
        }
        const parsedLines = [];
        for (let i = 0; i < form.lines.length; i++) {
            const ln = form.lines[i];
            if (!ln.line_date) {
                toast.error(`Row ${i + 1}: Please select a Date.`);
                return;
            }
            const [ry, rm] = ln.line_date.split("-").map(Number);
            if (ry !== Number(form.dpr_year) || rm !== Number(form.dpr_month)) {
                const mLabel = MONTHS.find((m) => m.value === Number(form.dpr_month))?.label || form.dpr_month;
                toast.error(`Row ${i + 1}: Date must be within ${mLabel} ${form.dpr_year}.`);
                return;
            }
            if (!ln.size || !ln.shift) {
                toast.error(`Row ${i + 1}: Size and Shift are required.`);
                return;
            }
            const aQty = ln.a_type_qty === "" ? 0 : Number(ln.a_type_qty);
            const bQty = ln.b_type_qty === "" ? 0 : Number(ln.b_type_qty);
            if (!Number.isFinite(aQty) || !Number.isFinite(bQty) || aQty < 0 || bQty < 0) {
                toast.error(`Row ${i + 1}: Enter valid non-negative numbers for A Type and B Type.`);
                return;
            }
            if (aQty + bQty <= 0) {
                toast.error(`Row ${i + 1}: Each production row must have A Type or B Type quantity > 0.`);
                return;
            }
            parsedLines.push({
                line_date: ln.line_date,
                size: ln.size,
                shift: ln.shift,
                a_type_qty: aQty,
                b_type_qty: bQty,
            });
        }
        saveMutation.mutate({
            client_name: form.client_name.trim(),
            project_name: form.project_name.trim(),
            station_name: form.station_name.trim(),
            dpr_month: Number(form.dpr_month),
            dpr_year: Number(form.dpr_year),
            remarks: form.remarks || null,
            lines: parsedLines,
        });
    };

    const handlePrintOrPdf = () => {
        if (!monthlyReport) return;
        const { meta, sizes, rows, summary } = monthlyReport;
        const headerSizes = sizes
            .map((sz) => `<th colspan="4">${sz}</th>`)
            .join("");
        const subHeaders = sizes
            .map(() => `<th>Day A</th><th>Day B</th><th>Night A</th><th>Night B</th>`)
            .join("");
        const bodyRows = rows
            .map((r) => {
                const cells = sizes
                    .map((sz) => {
                        const v = r.sizes[sz];
                        return `<td>${v.day_a || 0}</td><td>${v.day_b || 0}</td><td>${v.night_a || 0}</td><td>${v.night_b || 0}</td>`;
                    })
                    .join("");
                return `<tr><td><b>${r.date}</b></td>${cells}<td class="tot">${r.row_total}</td></tr>`;
            })
            .join("");
        const footerCols = sizes
            .map((sz) => {
                const c = summary.column_totals[sz];
                return `<td><b>${c.day_a}</b></td><td><b>${c.day_b}</b></td><td><b>${c.night_a}</b></td><td><b>${c.night_b}</b></td>`;
            })
            .join("");

        const html = `
            <html>
            <head>
                <title>Monthly DPR - ${meta.month_label}</title>
                <style>
                    @page { size: A4 landscape; margin: 5mm; }
                    * { box-sizing: border-box; }
                    body { font-family: Arial, sans-serif; font-size: 8px; color: #0f172a; margin: 0; padding: 0; }
                    h2 { text-align: center; margin: 3px 0 4px 0; font-size: 10.5px; }
                    .company-hdr { display: flex; align-items: center; border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; margin-bottom: 3px; }
                    .company-hdr img { height: 40px; width: auto; object-fit: contain; }
                    .company-info { flex: 1; text-align: center; padding-right: 40px; }
                    .company-name { color: #c00000; font-size: 13px; font-weight: bold; letter-spacing: 0.3px; }
                    .company-iso { color: #334155; font-size: 8.5px; font-weight: 600; margin-top: 1px; }
                    .company-addr { color: #0f172a; font-size: 8.5px; font-weight: 600; margin-top: 1px; }
                    .meta { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 10.5px; border: 1px solid #cbd5e1; padding: 5px 10px; background: #f8fafc; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #94a3b8; padding: 1.5px 3px; text-align: center; line-height: 1.15; }
                    th { background: #1e293b; color: #fff; font-size: 7.5px; }
                    .sub th { background: #334155; font-size: 7px; }
                    .tot { background: #eff6ff; font-weight: bold; }
                    .tfoot td { background: #e2e8f0; font-weight: bold; }
                    .summary { margin-top: 7px; display: flex; gap: 8px; flex-wrap: wrap; font-size: 10.5px; }
                    .sum-box { border: 1px solid #94a3b8; padding: 5px 10px; background: #f8fafc; border-radius: 3px; }
                </style>
            </head>
            <body>
                <div class="company-hdr">
                    <img src="${jbEngineeringLogo}" alt="Logo" />
                    <div class="company-info">
                        <div class="company-name">RE-BAR COUPLERS INDIA PRIVATE LIMITED</div>
                        <div class="company-iso">(An ISO 9001-14001-45001 certified Company)</div>
                        <div class="company-addr">10 A &amp; B, 23, Industrial Area at Village Nangal Jarialan Distt. Una -Himachal Pradesh-177212 INDIA</div>
                    </div>
                </div>
                <h2>DAILY PRODUCTION REPORT (DPR) — ${meta.month_label.toUpperCase()}</h2>
                <div class="meta">
                    <div><b>Client:</b> ${meta.client_name}</div>
                    <div><b>Project:</b> ${meta.project_name}</div>
                    <div><b>Station:</b> ${meta.station_name}</div>
                    <div><b>Equipment:</b> ${meta.equipment_name}</div>
                    <div><b>Month:</b> ${meta.month_label}</div>
                </div>
                <table>
                    <thead>
                        <tr><th rowspan="2">DATE</th>${headerSizes}<th rowspan="2">TOTAL</th></tr>
                        <tr class="sub">${subHeaders}</tr>
                    </thead>
                    <tbody>
                        ${bodyRows}
                        <tr class="tfoot"><td>TOTAL</td>${footerCols}<td>${summary.overall_monthly_total}</td></tr>
                    </tbody>
                </table>
                <div class="summary">
                    <div class="sum-box"><b>A Type Total:</b> ${summary.a_type_total}</div>
                    <div class="sum-box"><b>B Type Total:</b> ${summary.b_type_total}</div>
                    <div class="sum-box"><b>Day Shift Total:</b> ${summary.day_shift_total}</div>
                    <div class="sum-box"><b>Night Shift Total:</b> ${summary.night_shift_total}</div>
                    ${sizes.map((sz) => `<div class="sum-box"><b>${sz} Total:</b> ${summary.size_wise_totals[sz]}</div>`).join("")}
                    <div class="sum-box" style="background:#dbeafe"><b>Overall Monthly Total:</b> ${summary.overall_monthly_total}</div>
                </div>
            </body>
            </html>
        `;

        const iframe = document.createElement("iframe");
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
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            setTimeout(() => iframe.remove(), 1500);
        }, 300);
    };

    const canEdit = Boolean(perms?.can_edit_dpr);
    const canDelete = Boolean(perms?.can_delete);

    return (
        <div className="space-y-5">
            {/* Top Action & Filter Bar */}
            <Card>
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-bold">DPR Management</h2>
                            <p className="text-xs text-muted-foreground">
                                Project, Station, Equipment & Shift-wise Daily Production Reports
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button variant="outline" onClick={() => setSizeModalOpen(true)}>
                                <Plus className="h-4 w-4 mr-1.5" /> Add / Manage Size
                            </Button>
                            <Button onClick={openAdd} className="bg-teal-600 hover:bg-teal-700 text-white">
                                <Plus className="h-4 w-4 mr-1.5" /> Add DPR
                            </Button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t">
                        <select
                            value={clientId}
                            onChange={(e) => {
                                setClientId(e.target.value);
                                setProjectId("");
                                setStationId("");
                            }}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Clients</option>
                            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>

                        <select
                            value={projectId}
                            onChange={(e) => {
                                setProjectId(e.target.value);
                                setStationId("");
                            }}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Projects</option>
                            {filterProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>

                        <select
                            value={stationId}
                            onChange={(e) => setStationId(e.target.value)}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Stations</option>
                            {filterStations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>

                        <select
                            value={equipmentId}
                            onChange={(e) => setEquipmentId(e.target.value)}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Equipment</option>
                            {equipmentList.map((eq) => <option key={eq.id} value={eq.id}>{eq.name}</option>)}
                        </select>

                        <select
                            value={month}
                            onChange={(e) => setMonth(Number(e.target.value))}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>

                        <select
                            value={year}
                            onChange={(e) => setYear(Number(e.target.value))}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            {years.map((y) => <option key={y} value={y}>{y}</option>)}
                        </select>
                    </div>
                </CardContent>
            </Card>

            <Tabs value={activeTab} onValueChange={setActiveTab}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <TabsList>
                        <TabsTrigger value="entries">Daily DPR Entries ({dprs.length})</TabsTrigger>
                        <TabsTrigger value="monthly">
                            <Eye className="h-4 w-4 mr-1.5" /> Monthly DPR Report (Excel Format)
                        </TabsTrigger>
                    </TabsList>

                    {activeTab === "monthly" && (
                        <div className="flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" onClick={handlePrintOrPdf}>
                                <Printer className="h-4 w-4 mr-1.5" /> Print DPR
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={downloadingExcel}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={async () => {
                                    setDownloadingExcel(true);
                                    try {
                                        await siteApi.downloadMonthlyDPRExcel({
                                            client_id: clientId || undefined,
                                            project_id: projectId || undefined,
                                            station_id: stationId || undefined,
                                            equipment_id: equipmentId || undefined,
                                            month,
                                            year,
                                        });
                                        toast.success("Excel downloaded.");
                                    } catch (err) {
                                        toast.error(err?.message || "Failed to download Excel.");
                                    } finally {
                                        setDownloadingExcel(false);
                                    }
                                }}
                            >
                                <FileSpreadsheet className="h-4 w-4 mr-1.5" /> {downloadingExcel ? "Downloading..." : "Download Excel"}
                            </Button>
                        </div>
                    )}
                </div>

                {/* Tab 1: Daily DPR Entries */}
                <TabsContent value="entries" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Date</th>
                                        <th className="p-3 text-left">Client / Project</th>
                                        <th className="p-3 text-left">Station</th>
                                        <th className="p-3 text-left">Equipment</th>
                                        <th className="p-3 text-left">Production Breakdown</th>
                                        <th className="p-3 text-right">Total</th>
                                        <th className="p-3 text-left">Audit</th>
                                        <th className="p-3 text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingDprs ? (
                                        <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading DPR entries...</td></tr>
                                    ) : dprs.length === 0 ? (
                                        <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No DPR entries found for selected filters.</td></tr>
                                    ) : (
                                        dprs.map((d) => {
                                            const periodLabel = d.dpr_month && d.dpr_year
                                                ? `${MONTHS.find((m) => m.value === Number(d.dpr_month))?.label || d.dpr_month} ${d.dpr_year}`
                                                : fmtShortDate(d.dpr_date);
                                            return (
                                            <tr key={d.id} className="border-b hover:bg-muted/30">
                                                <td className="p-3 whitespace-nowrap font-medium">{periodLabel}</td>
                                                <td className="p-3">
                                                    <div className="font-medium">{d.project_name}</div>
                                                    <div className="text-xs text-muted-foreground">{d.client_name}</div>
                                                </td>
                                                <td className="p-3">{d.station_name}</td>
                                                <td className="p-3">{d.equipment_name || "-"}</td>
                                                <td className="p-3">
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {d.lines.map((ln, idx) => (
                                                            <Badge key={idx} variant="secondary" className="text-xs font-normal">
                                                                {ln.line_date ? `${fmtShortDate(ln.line_date)} • ` : ""}{ln.size} • {ln.shift}: A={ln.a_type_qty}, B={ln.b_type_qty}
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="p-3 text-right font-bold text-teal-700">{d.total_production}</td>
                                                <td className="p-3 text-xs text-muted-foreground">
                                                    <div>By: {d.created_by}</div>
                                                    <div>{fmtDateTime(d.created_at)}</div>
                                                </td>
                                                <td className="p-3 text-center whitespace-nowrap">
                                                    <div className="inline-flex gap-1">
                                                        {canEdit && (
                                                            <Button size="icon" variant="ghost" onClick={() => openEdit(d)} title="Edit DPR">
                                                                <Pencil className="h-4 w-4 text-blue-600" />
                                                            </Button>
                                                        )}
                                                        {canDelete && (
                                                            <Button size="icon" variant="ghost" onClick={() => setDeleteTarget(d)} title="Delete DPR">
                                                                <Trash2 className="h-4 w-4 text-red-600" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Tab 2: Monthly DPR Report (Excel Format) */}
                <TabsContent value="monthly" className="mt-4 space-y-4">
                    {loadingReport || !monthlyReport ? (
                        <Card><CardContent className="p-6 text-center text-muted-foreground">Generating monthly DPR...</CardContent></Card>
                    ) : (
                        <>
                            <Card>
                                <CardHeader className="pb-3 bg-muted/30 border-b">
                                    <div className="flex flex-wrap justify-between gap-3 text-xs sm:text-sm">
                                        <span><strong>Client:</strong> {monthlyReport.meta.client_name}</span>
                                        <span><strong>Project:</strong> {monthlyReport.meta.project_name}</span>
                                        <span><strong>Station:</strong> {monthlyReport.meta.station_name}</span>
                                        <span><strong>Equipment:</strong> {monthlyReport.meta.equipment_name}</span>
                                        <span><strong>Month:</strong> {monthlyReport.meta.month_label}</span>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-0 overflow-x-auto">
                                    <table className="w-full text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-slate-800 text-white">
                                                <th rowSpan={2} className="border border-slate-600 p-2 sticky left-0 bg-slate-800 z-10 min-w-[92px]">DATE</th>
                                                {monthlyReport.sizes.map((sz) => (
                                                    <th key={sz} colSpan={4} className="border border-slate-600 p-1.5 text-center">{sz}</th>
                                                ))}
                                                <th rowSpan={2} className="border border-slate-600 p-2 bg-slate-900">TOTAL</th>
                                            </tr>
                                            <tr className="bg-slate-700 text-white text-[10px]">
                                                {monthlyReport.sizes.map((sz) => (
                                                    <FragmentHeaders key={sz} />
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {monthlyReport.rows.map((r) => (
                                                <tr key={r.day} className="hover:bg-muted/40">
                                                    <td className="border p-1.5 font-medium text-center sticky left-0 bg-background">{r.date}</td>
                                                    {monthlyReport.sizes.map((sz) => {
                                                        const v = r.sizes[sz];
                                                        return (
                                                            <FragmentCells key={sz} v={v} />
                                                        );
                                                    })}
                                                    <td className="border p-1.5 text-center font-bold bg-blue-50/70">{r.row_total}</td>
                                                </tr>
                                            ))}
                                            <tr className="bg-slate-200 font-bold">
                                                <td className="border p-2 text-center sticky left-0 bg-slate-200">TOTAL</td>
                                                {monthlyReport.sizes.map((sz) => (
                                                    <FragmentCells key={sz} v={monthlyReport.summary.column_totals[sz]} />
                                                ))}
                                                <td className="border p-2 text-center bg-blue-100">{monthlyReport.summary.overall_monthly_total}</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </CardContent>
                            </Card>

                            {/* Summary Cards */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                                <SummaryBox label="A Type Total" value={monthlyReport.summary.a_type_total} />
                                <SummaryBox label="B Type Total" value={monthlyReport.summary.b_type_total} />
                                <SummaryBox label="Day Shift Total" value={monthlyReport.summary.day_shift_total} />
                                <SummaryBox label="Night Shift Total" value={monthlyReport.summary.night_shift_total} />
                                {monthlyReport.sizes.map((sz) => (
                                    <SummaryBox key={sz} label={`${sz} Total`} value={monthlyReport.summary.size_wise_totals[sz]} />
                                ))}
                                <SummaryBox label="Overall Monthly Total" value={monthlyReport.summary.overall_monthly_total} highlight />
                            </div>
                        </>
                    )}
                </TabsContent>
            </Tabs>

            {/* Add / Edit DPR Dialog */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
                    <DialogHeader>
                        <DialogTitle>{editingId ? "Edit DPR Entry" : "Add DPR Entry"}</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-4 min-h-0 flex-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 shrink-0">
                            <div>
                                <label className="text-xs font-medium block mb-1">Client *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.client_name}
                                    onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                                    placeholder="Type Client Name"
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-xs font-medium block mb-1">Project *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.project_name}
                                    onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                                    placeholder="Type Project Name"
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-xs font-medium block mb-1">Station *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.station_name}
                                    onChange={(e) => setForm({ ...form, station_name: e.target.value })}
                                    placeholder="Type Station Name"
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-xs font-medium block mb-1">Month *</label>
                                <select
                                    value={form.dpr_month}
                                    onChange={(e) => handlePeriodChange(e.target.value, form.dpr_year)}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                    required
                                >
                                    {MONTHS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-xs font-medium block mb-1">Year *</label>
                                <select
                                    value={form.dpr_year}
                                    onChange={(e) => handlePeriodChange(form.dpr_month, e.target.value)}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                    required
                                >
                                    {years.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-xs font-medium block mb-1">Remarks</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.remarks}
                                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                                    placeholder="Optional remarks"
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                                />
                            </div>
                        </div>

                        {/* Production Rows */}
                        <div className="flex flex-col border rounded-lg p-3 bg-muted/20 min-h-0 flex-1">
                            <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                                <span className="text-sm font-semibold">
                                    Production Rows (Multiple Dates, Sizes &amp; Shifts)
                                </span>
                                <Button type="button" size="sm" variant="outline" onClick={addLine}>
                                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Row
                                </Button>
                            </div>

                            <div className="overflow-auto max-h-[42vh] rounded border bg-background">
                                <table className="w-full text-sm border-collapse">
                                    <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur border-b text-[11px] text-muted-foreground">
                                        <tr>
                                            <th className="p-2 text-left font-medium min-w-[148px]">Date</th>
                                            <th className="p-2 text-left font-medium min-w-[110px]">Size</th>
                                            <th className="p-2 text-left font-medium min-w-[125px]">Shift</th>
                                            <th className="p-2 text-left font-medium min-w-[95px]">A Type</th>
                                            <th className="p-2 text-left font-medium min-w-[95px]">B Type</th>
                                            <th className="p-2 text-right font-medium min-w-[85px]">Total</th>
                                            <th className="p-2 text-center font-medium w-[48px]"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {form.lines.map((ln, idx) => {
                                            const rowTot = (parseFloat(ln.a_type_qty) || 0) + (parseFloat(ln.b_type_qty) || 0);
                                            return (
                                                <tr key={idx} className="border-b last:border-b-0 hover:bg-muted/20">
                                                    <td className="p-1.5">
                                                        <input
                                                            type="date"
                                                            value={ln.line_date}
                                                            min={monthBounds.minDate}
                                                            max={monthBounds.maxDate}
                                                            onChange={(e) => updateLine(idx, "line_date", e.target.value)}
                                                            className="h-9 w-full rounded border bg-background px-2 text-sm"
                                                            required
                                                        />
                                                    </td>
                                                    <td className="p-1.5">
                                                        <select
                                                            value={ln.size}
                                                            onChange={(e) => updateLine(idx, "size", e.target.value)}
                                                            className="h-9 w-full rounded border bg-background px-2 text-sm"
                                                        >
                                                            {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                                                        </select>
                                                    </td>
                                                    <td className="p-1.5">
                                                        <select
                                                            value={ln.shift}
                                                            onChange={(e) => updateLine(idx, "shift", e.target.value)}
                                                            className="h-9 w-full rounded border bg-background px-2 text-sm"
                                                        >
                                                            <option value="Day">Day Shift</option>
                                                            <option value="Night">Night Shift</option>
                                                        </select>
                                                    </td>
                                                    <td className="p-1.5">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={ln.a_type_qty}
                                                            onChange={(e) => updateLine(idx, "a_type_qty", e.target.value)}
                                                            className="h-9 w-full rounded border bg-background px-2 text-sm"
                                                            placeholder="0"
                                                        />
                                                    </td>
                                                    <td className="p-1.5">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={ln.b_type_qty}
                                                            onChange={(e) => updateLine(idx, "b_type_qty", e.target.value)}
                                                            className="h-9 w-full rounded border bg-background px-2 text-sm"
                                                            placeholder="0"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 text-right font-bold text-sm pr-3">
                                                        {rowTot}
                                                    </td>
                                                    <td className="p-1.5 text-center">
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            onClick={() => removeLine(idx)}
                                                            disabled={form.lines.length === 1}
                                                            title="Remove row"
                                                        >
                                                            <Trash2 className="h-4 w-4 text-red-500" />
                                                        </Button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div className="text-right text-sm font-bold pt-2 shrink-0">
                                Total Production: <span className="text-teal-700">{formTotal}</span>
                            </div>
                        </div>

                        <DialogFooter className="shrink-0">
                            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveMutation.isPending} className="bg-teal-600 hover:bg-teal-700 text-white">
                                {saveMutation.isPending ? "Saving..." : (editingId ? "Update DPR" : "Save DPR")}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Add / Manage Sizes Dialog */}
            <Dialog open={sizeModalOpen} onOpenChange={setSizeModalOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Manage DPR Sizes</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!newSizeName.trim()) return;
                            addSizeMut.mutate(newSizeName.trim());
                        }}
                        className="flex gap-2"
                    >
                        <input
                            type="text"
                            autoComplete="off"
                            value={newSizeName}
                            onChange={(e) => setNewSizeName(e.target.value)}
                            placeholder="e.g. 50mm, 12mm, 36mm"
                            className="h-9 flex-1 rounded-md border bg-background px-2.5 text-sm"
                            required
                        />
                        <Button type="submit" disabled={addSizeMut.isPending} className="bg-teal-600 hover:bg-teal-700 text-white">
                            {addSizeMut.isPending ? "Adding..." : "Add Size"}
                        </Button>
                    </form>
                    <div className="space-y-1.5 pt-2 max-h-60 overflow-y-auto">
                        {sizes.map((sz) => (
                            <div key={sz} className="flex items-center justify-between rounded border px-3 py-1.5 text-sm">
                                <span className="font-medium">{sz}</span>
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={sizes.length <= 1 || delSizeMut.isPending}
                                    onClick={() => delSizeMut.mutate(sz)}
                                    title="Remove size"
                                >
                                    <Trash2 className="h-4 w-4 text-red-500" />
                                </Button>
                            </div>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation */}
            <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Confirm Delete DPR</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-muted-foreground">
                        Are you sure you want to delete the DPR entry for <strong>{deleteTarget?.dpr_date}</strong> ({deleteTarget?.station_name})? This action will be recorded in the audit log.
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
                        <Button
                            variant="destructive"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(deleteTarget.id)}
                        >
                            {deleteMutation.isPending ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function FragmentHeaders() {
    return (
        <>
            <th className="border border-slate-600 p-1">Day A</th>
            <th className="border border-slate-600 p-1">Day B</th>
            <th className="border border-slate-600 p-1">Night A</th>
            <th className="border border-slate-600 p-1">Night B</th>
        </>
    );
}

function FragmentCells({ v }) {
    return (
        <>
            <td className="border p-1.5 text-center">{v?.day_a || 0}</td>
            <td className="border p-1.5 text-center">{v?.day_b || 0}</td>
            <td className="border p-1.5 text-center">{v?.night_a || 0}</td>
            <td className="border p-1.5 text-center">{v?.night_b || 0}</td>
        </>
    );
}

function SummaryBox({ label, value, highlight }) {
    return (
        <Card className={highlight ? "border-teal-400 bg-teal-50/70" : ""}>
            <CardContent className="p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-bold mt-0.5">{value}</p>
            </CardContent>
        </Card>
    );
}
