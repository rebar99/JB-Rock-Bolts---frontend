import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    Calendar,
    FileSpreadsheet,
    FilterX,
    Pencil,
    Plus,
    Printer,
    Trash2,
    FileDown,
    Eye,
} from "lucide-react";
import { toast } from "sonner";
import { siteApi } from "@/lib/siteOperationApi";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import ColumnFilterDropdown from "@/components/ui/ColumnFilterDropdown";
import { cn } from "@/lib/utils";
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
const DPR_COL_DEFAULTS = {
    date: 150,
    client_name: 180,
    project_name: 220,
    station_name: 180,
    total_production: 110,
    audit: 180,
    actions: 120,
};

const getDprPeriodLabel = (d) =>
    d.dpr_month && d.dpr_year
        ? `${MONTHS.find((m) => m.value === Number(d.dpr_month))?.label || d.dpr_month} ${d.dpr_year}`
        : fmtShortDate(d.dpr_date);

const getDprColDisplayValue = (d, key) => {
    switch (key) {
        case "date": return getDprPeriodLabel(d) || "";
        case "client_name": return d.client_name || "";
        case "project_name": return d.project_name || "";
        case "station_name": return d.station_name || "";
        case "total_production": return String(d.total_production ?? 0);
        case "audit": return d.created_by || "";
        default: return "";
    }
};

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

const emptySizeCells = () => ({
    day_a: "0",
    day_b: "0",
    night_a: "0",
    night_b: "0",
});

const createEmptyDateRow = (lineDate = "", sizeList = SIZES) => ({
    line_date: lineDate,
    cells: Object.fromEntries(sizeList.map((sz) => [sz, emptySizeCells()])),
});

const fmtQty = (n) => {
    const num = Number(n) || 0;
    return Number.isInteger(num) ? num : Number(num.toFixed(2));
};

const buildMatrixRowsFromLines = (lines = [], fallbackDate = "", sizeList = SIZES) => {
    if (!lines || lines.length === 0) {
        return [createEmptyDateRow(fallbackDate, sizeList)];
    }
    const byDate = new Map();
    for (const ln of lines) {
        const dt = ln.line_date || fallbackDate;
        if (!byDate.has(dt)) {
            byDate.set(dt, createEmptyDateRow(dt, sizeList));
        }
        const row = byDate.get(dt);
        if (!row.cells[ln.size]) {
            row.cells[ln.size] = emptySizeCells();
        }
        const cell = row.cells[ln.size];
        const aVal = parseFloat(ln.a_type_qty) || 0;
        const bVal = parseFloat(ln.b_type_qty) || 0;
        if (ln.shift === "Night") {
            cell.night_a = String(fmtQty((parseFloat(cell.night_a) || 0) + aVal));
            cell.night_b = String(fmtQty((parseFloat(cell.night_b) || 0) + bVal));
        } else {
            cell.day_a = String(fmtQty((parseFloat(cell.day_a) || 0) + aVal));
            cell.day_b = String(fmtQty((parseFloat(cell.day_b) || 0) + bVal));
        }
    }
    return Array.from(byDate.values()).sort((a, b) => a.line_date.localeCompare(b.line_date));
};

const nextAvailableDate = (existingRows, m, y) => {
    const { daysInMonth } = getMonthBounds(Number(m), Number(y));
    const used = new Set(existingRows.map((r) => r.line_date).filter(Boolean));
    const lastDate = existingRows[existingRows.length - 1]?.line_date;
    if (lastDate && lastDate.startsWith(`${y}-${pad2(m)}-`)) {
        const lastDay = Number(lastDate.split("-")[2]) || 1;
        for (let d = lastDay + 1; d <= daysInMonth; d++) {
            const candidate = `${y}-${pad2(m)}-${pad2(d)}`;
            if (!used.has(candidate)) return candidate;
        }
    }
    for (let d = 1; d <= daysInMonth; d++) {
        const candidate = `${y}-${pad2(m)}-${pad2(d)}`;
        if (!used.has(candidate)) return candidate;
    }
    return null;
};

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
        rows: [createEmptyDateRow(defaultDateForMonth(now.getMonth() + 1, now.getFullYear()), SIZES)],
    });

    // Delete confirmation
    const [viewTarget, setViewTarget] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const { widths: colWidths, startResize } = useResizableColumns("colw:dpr-entries-v1", DPR_COL_DEFAULTS);
    const [colFilters, setColFilters] = useState({});
    const [sortKey, setSortKey] = useState(null);
    const [sortDir, setSortDir] = useState("asc");

    const handleColSort = (key, dir) => {
        if (!dir) {
            setSortKey(null);
            setSortDir("asc");
        } else {
            setSortKey(key);
            setSortDir(dir);
        }
    };

    const hasActiveColFilters = useMemo(
        () => Object.values(colFilters).some((v) => Array.isArray(v)),
        [colFilters]
    );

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

    const columnUniqueValues = useMemo(() => {
        const keys = ["date", "client_name", "project_name", "station_name", "total_production", "audit"];
        const out = {};
        keys.forEach((k) => {
            const set = new Set(dprs.map((d) => getDprColDisplayValue(d, k)));
            const arr = Array.from(set);
            if (k === "total_production") {
                arr.sort((a, b) => Number(a) - Number(b));
            } else {
                arr.sort((a, b) => a.localeCompare(b));
            }
            out[k] = arr;
        });
        return out;
    }, [dprs]);

    const displayedDprs = useMemo(() => {
        let rows = dprs;
        Object.entries(colFilters).forEach(([colKey, allowed]) => {
            if (Array.isArray(allowed)) {
                const allowedSet = new Set(allowed);
                rows = rows.filter((d) => allowedSet.has(getDprColDisplayValue(d, colKey)));
            }
        });
        if (sortKey) {
            rows = [...rows].sort((a, b) => {
                const av = getDprColDisplayValue(a, sortKey);
                const bv = getDprColDisplayValue(b, sortKey);
                const cmp = sortKey === "total_production"
                    ? Number(av) - Number(bv)
                    : av.localeCompare(bv);
                return sortDir === "desc" ? -cmp : cmp;
            });
        }
        return rows;
    }, [dprs, colFilters, sortKey, sortDir]);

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
            rows: [createEmptyDateRow(defaultDateForMonth(selMonth, selYear), sizes)],
        });
        setModalOpen(true);
    };

    const openEdit = (entry) => {
        setEditingId(entry.id);
        const fallbackParts = (entry.dpr_date || "").split("-");
        const entryYear = entry.dpr_year || Number(fallbackParts[0]) || now.getFullYear();
        const entryMonth = entry.dpr_month || Number(fallbackParts[1]) || now.getMonth() + 1;
        const fallbackDate = entry.dpr_date || defaultDateForMonth(entryMonth, entryYear);
        const allSizes = [...sizes];
        for (const ln of entry.lines || []) {
            if (ln.size && !allSizes.includes(ln.size)) {
                allSizes.push(ln.size);
            }
        }
        setForm({
            client_name: entry.client_name || "",
            project_name: entry.project_name || "",
            station_name: entry.station_name || "",
            dpr_month: entryMonth,
            dpr_year: entryYear,
            remarks: entry.remarks || "",
            rows: buildMatrixRowsFromLines(entry.lines || [], fallbackDate, allSizes),
        });
        setModalOpen(true);
    };

    const tableSizes = useMemo(() => {
        const list = [...sizes];
        for (const row of form.rows) {
            for (const sz of Object.keys(row.cells || {})) {
                if (!list.includes(sz)) list.push(sz);
            }
        }
        return list;
    }, [sizes, form.rows]);

    const handlePeriodChange = (newMonth, newYear) => {
        const m = Number(newMonth);
        const y = Number(newYear);
        const { daysInMonth } = getMonthBounds(m, y);
        setForm((prev) => {
            const seen = new Set();
            const mapped = [];
            for (const r of prev.rows) {
                let nextDate;
                if (!r.line_date) {
                    nextDate = defaultDateForMonth(m, y);
                } else {
                    const parts = r.line_date.split("-");
                    if (parts.length === 3 && Number(parts[0]) === y && Number(parts[1]) === m) {
                        nextDate = r.line_date;
                    } else {
                        const origDay = Math.min(Number(parts[2]) || 1, daysInMonth);
                        nextDate = `${y}-${pad2(m)}-${pad2(origDay)}`;
                    }
                }
                if (!seen.has(nextDate)) {
                    seen.add(nextDate);
                    mapped.push({ ...r, line_date: nextDate });
                }
            }
            return {
                ...prev,
                dpr_month: m,
                dpr_year: y,
                rows: mapped.length ? mapped : [createEmptyDateRow(defaultDateForMonth(m, y), sizes)],
            };
        });
    };

    const updateRowDate = (idx, newDate) => {
        if (newDate && form.rows.some((r, i) => i !== idx && r.line_date === newDate)) {
            toast.error(`Date ${fmtShortDate(newDate)} already exists in the table. Please update the existing row.`);
            return;
        }
        setForm((prev) => {
            const next = [...prev.rows];
            next[idx] = { ...next[idx], line_date: newDate };
            return { ...prev, rows: next };
        });
    };

    const updateCell = (idx, size, field, val) => {
        setForm((prev) => {
            const next = [...prev.rows];
            const row = next[idx];
            const prevSizeCells = row.cells[size] || emptySizeCells();
            next[idx] = {
                ...row,
                cells: {
                    ...row.cells,
                    [size]: {
                        ...prevSizeCells,
                        [field]: val,
                    },
                },
            };
            return { ...prev, rows: next };
        });
    };

    const addDateRow = () => {
        const nextDate = nextAvailableDate(form.rows, form.dpr_month, form.dpr_year);
        if (!nextDate) {
            toast.info("All dates for this month are already added.");
            return;
        }
        setForm((prev) => ({
            ...prev,
            rows: [...prev.rows, createEmptyDateRow(nextDate, tableSizes)],
        }));
    };

    const removeDateRow = (idx) =>
        setForm((prev) => ({
            ...prev,
            rows: prev.rows.length > 1 ? prev.rows.filter((_, i) => i !== idx) : prev.rows,
        }));

    const formTotals = useMemo(() => {
        const columnTotals = Object.fromEntries(
            tableSizes.map((sz) => [sz, { day_a: 0, day_b: 0, night_a: 0, night_b: 0, total: 0 }])
        );
        const rowTotals = [];
        let dayShiftTotal = 0;
        let nightShiftTotal = 0;
        let aTypeTotal = 0;
        let bTypeTotal = 0;
        let overallTotal = 0;

        for (const row of form.rows) {
            let rowTot = 0;
            for (const sz of tableSizes) {
                const c = row.cells?.[sz] || {};
                const da = parseFloat(c.day_a) || 0;
                const db = parseFloat(c.day_b) || 0;
                const na = parseFloat(c.night_a) || 0;
                const nb = parseFloat(c.night_b) || 0;
                const cellSum = da + db + na + nb;

                columnTotals[sz].day_a += da;
                columnTotals[sz].day_b += db;
                columnTotals[sz].night_a += na;
                columnTotals[sz].night_b += nb;
                columnTotals[sz].total += cellSum;

                dayShiftTotal += da + db;
                nightShiftTotal += na + nb;
                aTypeTotal += da + na;
                bTypeTotal += db + nb;
                rowTot += cellSum;
                overallTotal += cellSum;
            }
            rowTotals.push(rowTot);
        }

        return {
            rowTotals,
            columnTotals,
            dayShiftTotal,
            nightShiftTotal,
            aTypeTotal,
            bTypeTotal,
            overallTotal,
        };
    }, [form.rows, tableSizes]);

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
        const seenDates = new Set();
        for (let i = 0; i < form.rows.length; i++) {
            const row = form.rows[i];
            if (!row.line_date) {
                toast.error(`Row ${i + 1}: Please select a Date.`);
                return;
            }
            if (seenDates.has(row.line_date)) {
                toast.error(`Duplicate date ${fmtShortDate(row.line_date)} found. Please keep only one row per date.`);
                return;
            }
            seenDates.add(row.line_date);

            const [ry, rm] = row.line_date.split("-").map(Number);
            if (ry !== Number(form.dpr_year) || rm !== Number(form.dpr_month)) {
                const mLabel = MONTHS.find((m) => m.value === Number(form.dpr_month))?.label || form.dpr_month;
                toast.error(`Row ${i + 1}: Date must be within ${mLabel} ${form.dpr_year}.`);
                return;
            }

            for (const sz of tableSizes) {
                const c = row.cells?.[sz] || {};
                const da = c.day_a === "" || c.day_a === undefined ? 0 : Number(c.day_a);
                const db = c.day_b === "" || c.day_b === undefined ? 0 : Number(c.day_b);
                const na = c.night_a === "" || c.night_a === undefined ? 0 : Number(c.night_a);
                const nb = c.night_b === "" || c.night_b === undefined ? 0 : Number(c.night_b);
                if (
                    !Number.isFinite(da) || !Number.isFinite(db) ||
                    !Number.isFinite(na) || !Number.isFinite(nb) ||
                    da < 0 || db < 0 || na < 0 || nb < 0
                ) {
                    toast.error(`${fmtShortDate(row.line_date)} (${sz}): Enter valid non-negative numbers.`);
                    return;
                }
                if (da + db > 0) {
                    parsedLines.push({
                        line_date: row.line_date,
                        size: sz,
                        shift: "Day",
                        a_type_qty: da,
                        b_type_qty: db,
                    });
                }
                if (na + nb > 0) {
                    parsedLines.push({
                        line_date: row.line_date,
                        size: sz,
                        shift: "Night",
                        a_type_qty: na,
                        b_type_qty: nb,
                    });
                }
            }
        }
        if (parsedLines.length === 0) {
            toast.error("Please enter at least one production quantity greater than 0.");
            return;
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
                        <TabsTrigger value="entries">Daily DPR Entries ({displayedDprs.length}{hasActiveColFilters ? ` / ${dprs.length}` : ""})</TabsTrigger>
                        <TabsTrigger value="monthly">
                            <Eye className="h-4 w-4 mr-1.5" /> Monthly DPR Report (Excel Format)
                        </TabsTrigger>
                    </TabsList>

                    {activeTab === "entries" && hasActiveColFilters && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setColFilters({})}
                            className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                            <FilterX className="h-3.5 w-3.5 mr-1.5" /> Clear Column Filters
                        </Button>
                    )}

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
                            <table className="w-full text-sm table-fixed">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        {[
                                            { key: "date", label: "Date", alignClass: "text-left px-3" },
                                            { key: "client_name", label: "Client Name", alignClass: "text-left px-3" },
                                            { key: "project_name", label: "Project Name", alignClass: "text-left px-3" },
                                            { key: "station_name", label: "Station", alignClass: "text-left px-3" },
                                            { key: "total_production", label: "Total", alignClass: "text-right px-3" },
                                            { key: "audit", label: "Activity", alignClass: "text-left px-3" },
                                            { key: "actions", label: "Actions", alignClass: "text-center px-3" },
                                        ].map(({ key, label, alignClass }) => (
                                            <th
                                                key={key}
                                                style={{ width: colWidths[key], minWidth: colWidths[key], maxWidth: colWidths[key] }}
                                                className={cn(
                                                    "relative py-2.5 border-r border-border/60 last:border-r-0 select-none group/col",
                                                    alignClass
                                                )}
                                            >
                                                {key === "actions" ? (
                                                    <span className="truncate block font-semibold">{label}</span>
                                                ) : (
                                                    <ColumnFilterDropdown
                                                        label={label}
                                                        colKey={key}
                                                        allValues={columnUniqueValues[key] || []}
                                                        activeFilters={colFilters}
                                                        setActiveFilters={setColFilters}
                                                        sortKey={sortKey}
                                                        sortDir={sortDir}
                                                        onSort={handleColSort}
                                                        align={alignClass.includes("text-right") ? "right" : alignClass.includes("text-center") ? "center" : "left"}
                                                    />
                                                )}
                                                <div
                                                    onMouseDown={startResize(key)}
                                                    className="absolute right-0 top-0 bottom-0 w-2.5 cursor-col-resize z-20 flex items-center justify-center hover:bg-blue-500/20 group/handle"
                                                    title="Drag to resize column"
                                                >
                                                    <div className="w-[2px] h-full bg-blue-400/70 group-hover/handle:bg-blue-600 group-hover/handle:w-[3px] transition-all" />
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingDprs ? (
                                        <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Loading DPR entries...</td></tr>
                                    ) : displayedDprs.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="p-6 text-center text-muted-foreground">
                                                {hasActiveColFilters ? "No DPR entries match the selected column filters." : "No DPR entries found for selected filters."}
                                            </td>
                                        </tr>
                                    ) : (
                                        displayedDprs.map((d) => {
                                            const periodLabel = getDprPeriodLabel(d);
                                            return (
                                            <tr key={d.id} className="border-b hover:bg-muted/30">
                                                <td style={{ width: colWidths.date, minWidth: colWidths.date, maxWidth: colWidths.date }} className="p-3 whitespace-nowrap font-medium truncate" title={periodLabel}>
                                                    {periodLabel}
                                                </td>
                                                <td style={{ width: colWidths.client_name, minWidth: colWidths.client_name, maxWidth: colWidths.client_name }} className="p-3 truncate" title={d.client_name || ""}>
                                                    {d.client_name || "—"}
                                                </td>
                                                <td style={{ width: colWidths.project_name, minWidth: colWidths.project_name, maxWidth: colWidths.project_name }} className="p-3 font-medium truncate" title={d.project_name || ""}>
                                                    {d.project_name || "—"}
                                                </td>
                                                <td style={{ width: colWidths.station_name, minWidth: colWidths.station_name, maxWidth: colWidths.station_name }} className="p-3 truncate" title={d.station_name || ""}>
                                                    {d.station_name || "—"}
                                                </td>
                                                <td style={{ width: colWidths.total_production, minWidth: colWidths.total_production, maxWidth: colWidths.total_production }} className="p-3 text-right font-bold text-teal-700 truncate">
                                                    {d.total_production}
                                                </td>
                                                <td style={{ width: colWidths.audit, minWidth: colWidths.audit, maxWidth: colWidths.audit }} className="p-3 text-xs text-muted-foreground">
                                                    <div className="truncate" title={d.created_by}>By: {d.created_by}</div>
                                                    <div className="truncate">{fmtDateTime(d.created_at)}</div>
                                                </td>
                                                <td style={{ width: colWidths.actions, minWidth: colWidths.actions, maxWidth: colWidths.actions }} className="p-3 text-center whitespace-nowrap">
                                                    <div className="inline-flex gap-1">
                                                        <Button size="icon" variant="ghost" onClick={() => setViewTarget(d)} title="View DPR">
                                                            <Eye className="h-4 w-4 text-teal-600" />
                                                        </Button>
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
                <DialogContent className="w-[95vw] max-w-[1240px] sm:max-w-[1240px] max-h-[90vh] flex flex-col p-5">
                    <DialogHeader className="pb-2 border-b">
                        <DialogTitle className="text-base font-bold text-slate-800">
                            {editingId ? "Edit DPR Entry" : "Add DPR Entry"}
                        </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-3 min-h-0 flex-1 pt-1">
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 shrink-0 bg-slate-50/80 p-3 rounded-lg border border-slate-200">
                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Client *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.client_name}
                                    onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                                    placeholder="Client Name"
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-blue-500 focus:outline-none"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Project *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.project_name}
                                    onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                                    placeholder="Project Name"
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-blue-500 focus:outline-none"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Station *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.station_name}
                                    onChange={(e) => setForm({ ...form, station_name: e.target.value })}
                                    placeholder="Station Name"
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-blue-500 focus:outline-none"
                                    required
                                />
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Month *</label>
                                <select
                                    value={form.dpr_month}
                                    onChange={(e) => handlePeriodChange(e.target.value, form.dpr_year)}
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs focus:border-blue-500 focus:outline-none"
                                    required
                                >
                                    {MONTHS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Year *</label>
                                <select
                                    value={form.dpr_year}
                                    onChange={(e) => handlePeriodChange(form.dpr_month, e.target.value)}
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs focus:border-blue-500 focus:outline-none"
                                    required
                                >
                                    {years.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Remarks</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    value={form.remarks}
                                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                                    placeholder="Optional remarks"
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-blue-500 focus:outline-none"
                                />
                            </div>
                        </div>

                        {/* Excel-Style Horizontal Production Table */}
                        <div className="flex flex-col border border-slate-200 rounded-lg p-3 bg-slate-50/50 min-h-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
                                <span className="text-xs sm:text-sm font-semibold text-slate-800">
                                    Production Entry (Multiple Dates, Sizes &amp; Shifts)
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setSizeModalOpen(true)}
                                        className="h-8 text-xs"
                                    >
                                        <Plus className="h-3.5 w-3.5 mr-1" /> Add Size
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={addDateRow}
                                        className="h-8 text-xs border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                                    >
                                        <Plus className="h-3.5 w-3.5 mr-1" /> Add Row
                                    </Button>
                                </div>
                            </div>

                            <div className="overflow-auto max-h-[46vh] rounded-md border border-slate-300 bg-white shadow-xs">
                                <table className="w-full text-xs border-collapse">
                                    <thead className="sticky top-0 z-20">
                                        <tr className="bg-[#1e3a5f] text-white">
                                            <th
                                                rowSpan={2}
                                                className="border border-slate-600/80 p-2 sticky left-0 bg-[#1e3a5f] z-30 min-w-[132px] text-center font-semibold tracking-wide"
                                            >
                                                DATE
                                            </th>
                                            {tableSizes.map((sz) => (
                                                <th
                                                    key={sz}
                                                    colSpan={4}
                                                    className="border border-slate-600/80 p-1.5 text-center font-semibold whitespace-nowrap tracking-wide"
                                                >
                                                    {sz}
                                                </th>
                                            ))}
                                            <th
                                                rowSpan={2}
                                                className="border border-slate-600/80 p-2 bg-[#0f4c5c] text-center font-semibold min-w-[74px]"
                                            >
                                                TOTAL
                                            </th>
                                            <th
                                                rowSpan={2}
                                                className="border border-slate-600/80 p-1.5 bg-[#162b47] text-center w-[40px]"
                                            ></th>
                                        </tr>
                                        <tr className="text-white text-[10px] font-medium">
                                            {tableSizes.map((sz) => (
                                                <ExcelEntrySubHeaders key={sz} />
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {form.rows.map((row, idx) => (
                                            <tr key={idx} className="odd:bg-white even:bg-slate-50/70 hover:bg-blue-50/30 transition-colors">
                                                <td className="border border-slate-200 p-1 sticky left-0 bg-inherit z-10">
                                                    <input
                                                        type="date"
                                                        value={row.line_date}
                                                        min={monthBounds.minDate}
                                                        max={monthBounds.maxDate}
                                                        onChange={(e) => updateRowDate(idx, e.target.value)}
                                                        className="h-8 w-full min-w-[122px] rounded border border-slate-300 bg-white px-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                                                        required
                                                    />
                                                </td>
                                                {tableSizes.map((sz) => {
                                                    const cell = row.cells?.[sz] || emptySizeCells();
                                                    return (
                                                        <ExcelEntrySizeCells
                                                            key={sz}
                                                            cell={cell}
                                                            onChange={(field, val) => updateCell(idx, sz, field, val)}
                                                        />
                                                    );
                                                })}
                                                <td className="border border-slate-200 p-1.5 text-center font-bold bg-teal-50/90 text-teal-800">
                                                    {fmtQty(formTotals.rowTotals[idx] || 0)}
                                                </td>
                                                <td className="border border-slate-200 p-1 text-center">
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7 hover:bg-red-50"
                                                        onClick={() => removeDateRow(idx)}
                                                        disabled={form.rows.length === 1}
                                                        title="Remove date row"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                        <tr className="bg-slate-100 font-bold sticky bottom-0 z-10 border-t-2 border-slate-300 text-slate-800">
                                            <td className="border border-slate-300 p-2 text-center sticky left-0 bg-slate-200 z-20">
                                                TOTAL
                                            </td>
                                            {tableSizes.map((sz) => {
                                                const col = formTotals.columnTotals[sz] || {};
                                                return (
                                                    <FragmentCells key={sz} v={{
                                                        day_a: fmtQty(col.day_a),
                                                        day_b: fmtQty(col.day_b),
                                                        night_a: fmtQty(col.night_a),
                                                        night_b: fmtQty(col.night_b),
                                                    }} />
                                                );
                                            })}
                                            <td className="border border-slate-300 p-2 text-center bg-teal-600 text-white font-bold">
                                                {fmtQty(formTotals.overallTotal)}
                                            </td>
                                            <td className="border border-slate-300 p-1 bg-slate-100"></td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            {/* Automatic Summary Totals */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 text-xs shrink-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-sky-900">
                                        <strong>Day Shift:</strong> {fmtQty(formTotals.dayShiftTotal)}
                                    </span>
                                    <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-indigo-900">
                                        <strong>Night Shift:</strong> {fmtQty(formTotals.nightShiftTotal)}
                                    </span>
                                    <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-900">
                                        <strong>A Type:</strong> {fmtQty(formTotals.aTypeTotal)}
                                    </span>
                                    <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-900">
                                        <strong>B Type:</strong> {fmtQty(formTotals.bTypeTotal)}
                                    </span>
                                    {tableSizes.map((sz) => (
                                        <span key={sz} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700">
                                            <strong>{sz}:</strong> {fmtQty(formTotals.columnTotals[sz]?.total || 0)}
                                        </span>
                                    ))}
                                </div>
                                <div className="text-xs sm:text-sm font-bold rounded-md bg-teal-600 text-white px-3.5 py-1.5 shadow-xs">
                                    Overall Total Production: {fmtQty(formTotals.overallTotal)}
                                </div>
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
            {/* View DPR Details Dialog */}
            <Dialog open={!!viewTarget} onOpenChange={(o) => !o && setViewTarget(null)}>
                <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>DPR Details</DialogTitle>
                    </DialogHeader>
                    {viewTarget && (
                        <div className="space-y-4 text-sm">
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Period / Date</p>
                                    <p className="font-semibold">
                                        {viewTarget.dpr_month && viewTarget.dpr_year
                                            ? `${MONTHS.find((m) => m.value === Number(viewTarget.dpr_month))?.label || viewTarget.dpr_month} ${viewTarget.dpr_year}`
                                            : fmtShortDate(viewTarget.dpr_date)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Client</p>
                                    <p className="font-medium">{viewTarget.client_name || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Project</p>
                                    <p className="font-medium">{viewTarget.project_name || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Station</p>
                                    <p className="font-medium">{viewTarget.station_name || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Equipment</p>
                                    <p className="font-medium">{viewTarget.equipment_name || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total Production</p>
                                    <p className="font-bold text-teal-700">{viewTarget.total_production}</p>
                                </div>
                                {viewTarget.remarks && (
                                    <div className="col-span-2 sm:col-span-3">
                                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remarks</p>
                                        <p className="font-medium">{viewTarget.remarks}</p>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2">
                                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    Production Breakdown ({viewTarget.lines?.length || 0})
                                </h4>
                                <div className="overflow-x-auto rounded-md border">
                                    <table className="w-full text-xs">
                                        <thead className="bg-muted/60 border-b">
                                            <tr>
                                                <th className="p-2 text-left">Date</th>
                                                <th className="p-2 text-left">Size</th>
                                                <th className="p-2 text-left">Shift</th>
                                                <th className="p-2 text-right">A Type</th>
                                                <th className="p-2 text-right">B Type</th>
                                                <th className="p-2 text-right">Line Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(viewTarget.lines || []).length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} className="p-4 text-center text-muted-foreground">
                                                        No production lines recorded.
                                                    </td>
                                                </tr>
                                            ) : (
                                                viewTarget.lines.map((ln, idx) => {
                                                    const lineTotal = (Number(ln.a_type_qty) || 0) + (Number(ln.b_type_qty) || 0);
                                                    return (
                                                        <tr key={idx} className="border-b last:border-b-0">
                                                            <td className="p-2 whitespace-nowrap">{ln.line_date ? fmtShortDate(ln.line_date) : "—"}</td>
                                                            <td className="p-2 font-medium">{ln.size}</td>
                                                            <td className="p-2">{ln.shift}</td>
                                                            <td className="p-2 text-right">{ln.a_type_qty}</td>
                                                            <td className="p-2 text-right">{ln.b_type_qty}</td>
                                                            <td className="p-2 text-right font-semibold text-teal-700">{lineTotal}</td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="text-xs text-muted-foreground border-t pt-2 flex flex-wrap justify-between gap-2">
                                <span>Created By: <strong className="text-foreground">{viewTarget.created_by || "—"}</strong></span>
                                <span>{fmtDateTime(viewTarget.created_at)}</span>
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        {canEdit && viewTarget && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    const entry = viewTarget;
                                    setViewTarget(null);
                                    openEdit(entry);
                                }}
                            >
                                <Pencil className="h-4 w-4 mr-1.5" /> Edit DPR
                            </Button>
                        )}
                        <Button type="button" onClick={() => setViewTarget(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirm Dialog */}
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

function ExcelEntrySubHeaders() {
    return (
        <>
            <th className="border border-slate-600/80 bg-sky-700 px-2 py-1.5 text-center min-w-[74px]" title="Day Shift - A Type">Day A</th>
            <th className="border border-slate-600/80 bg-sky-700 px-2 py-1.5 text-center min-w-[74px]" title="Day Shift - B Type">Day B</th>
            <th className="border border-slate-600/80 bg-indigo-900 px-2 py-1.5 text-center min-w-[74px]" title="Night Shift - A Type">Night A</th>
            <th className="border border-slate-600/80 bg-indigo-900 px-2 py-1.5 text-center min-w-[74px]" title="Night Shift - B Type">Night B</th>
        </>
    );
}

function ExcelEntrySizeCells({ cell, onChange }) {
    const fields = [
        { key: "day_a", tdCls: "bg-sky-50/40", focusCls: "focus:border-sky-500 focus:bg-sky-50" },
        { key: "day_b", tdCls: "bg-sky-50/40", focusCls: "focus:border-sky-500 focus:bg-sky-50" },
        { key: "night_a", tdCls: "bg-indigo-50/40", focusCls: "focus:border-indigo-500 focus:bg-indigo-50" },
        { key: "night_b", tdCls: "bg-indigo-50/40", focusCls: "focus:border-indigo-500 focus:bg-indigo-50" },
    ];
    return (
        <>
            {fields.map(({ key, tdCls, focusCls }) => {
                const rawVal = cell[key] ?? "0";
                const isNonZero = (parseFloat(rawVal) || 0) > 0;
                return (
                    <td key={key} className={`border border-slate-200 p-1 ${tdCls}`}>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={rawVal}
                            onFocus={(e) => e.target.select()}
                            onBlur={(e) => {
                                if (e.target.value === "") onChange(key, "0");
                            }}
                            onChange={(e) => onChange(key, e.target.value)}
                            className={`h-9 w-full min-w-[66px] rounded border border-slate-200/80 hover:border-slate-400 focus:outline-none bg-white/70 px-1.5 text-center text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${focusCls} ${
                                isNonZero ? "font-bold text-slate-950" : "text-slate-600"
                            }`}
                            placeholder="0"
                        />
                    </td>
                );
            })}
        </>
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
