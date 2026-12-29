import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    ArrowLeft,
    CheckCircle2,
    ClipboardList,
    Download,
    FileSpreadsheet,
    FileText,
    GripVertical,
    Lock,
    Printer,
    RefreshCw,
    RotateCcw,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Boxes,
    TrendingUp,
    TrendingDown,
    Wallet,
    AlertCircle,
    Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    fetchStoreGroupWiseStockReport,
    exportStoreGroupWiseStockExcel,
    verifyStoreGroupStockReport,
    fetchDailyWiseReportConfig,
    updateDailyWiseReportConfig,
    verifyDailyWiseReport,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { jbecLogo } from "@/assets/jbecLogoData";
import { toast } from "sonner";

const apiBase = () => import.meta.env.VITE_API_URL || (typeof window !== "undefined" ? window.location.origin : "");

function fmtVerifiedAt(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace("T", " ");
    return d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

const money = (value) =>
    `₹${Number(value || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

const qty = (value) =>
    Number(value || 0).toLocaleString("en-IN", {
        maximumFractionDigits: 4,
    });

const escapeHtml = (val) =>
    String(val ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");

function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function monthStartISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
}

function buildSignaturesHtml(signatories = []) {
    if (!signatories || signatories.length === 0) return "";
    const base = apiBase();
    const cols = signatories
        .map((sig) => {
            const isNameOnly = sig.display_mode === "name_only";
            const imgSrc = !isNameOnly
                ? (sig.signature_data_uri || (sig.signature_url ? `${base}${sig.signature_url}` : ""))
                : "";
            const imgHtml =
                !isNameOnly && sig.is_verified && imgSrc
                    ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(sig.designation)}" class="sig-img" />`
                    : isNameOnly && sig.employee_name
                        ? `<div class="sig-blank" style="display:flex;align-items:flex-end;justify-content:center;font-weight:600;font-size:10px;color:#0f172a;padding-bottom:2px;">${escapeHtml(sig.employee_name)}</div>`
                        : `<div class="sig-blank">&nbsp;</div>`;
            return `
            <div class="sig-box">
                <div class="sig-img-wrap">${imgHtml}</div>
                <div class="sig-line"></div>
                <div class="sig-name">${escapeHtml(sig.designation)}</div>
            </div>`;
        })
        .join("");
    return `<div class="sig-row">${cols}</div>`;
}

const DAILY_ORDER_STORAGE_KEY = "daily-monitoring-item-order-v1";

function getDailyItemKey(it) {
    return `${it?.id ?? ""}:${it?.group_name ?? ""}:${it?.item_name ?? ""}`;
}

function applyDailyOrder(items, orderKeys = []) {
    if (!Array.isArray(orderKeys) || orderKeys.length === 0) return items;
    const rank = new Map();
    orderKeys.forEach((k, i) => {
        if (!rank.has(k)) rank.set(k, i);
    });
    return [...items].sort((a, b) => {
        const ra = rank.has(getDailyItemKey(a)) ? rank.get(getDailyItemKey(a)) : Number.MAX_SAFE_INTEGER;
        const rb = rank.has(getDailyItemKey(b)) ? rank.get(getDailyItemKey(b)) : Number.MAX_SAFE_INTEGER;
        return ra - rb;
    });
}

function loadSavedDailyOrder() {
    if (typeof window === "undefined") return [];
    try {
        const raw = window.localStorage.getItem(DAILY_ORDER_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function buildPrintableHtml(report, titleMode = "print", isDailyMode = false, customOrder = []) {
    const groups = report?.groups || [];
    const totals = report?.overall_totals || {};
    const signatories = report?.verification?.signatories || [];
    const signaturesHtml = buildSignaturesHtml(signatories);
    const dateLabel = `Date: ${report?.date_from || ""} to ${report?.date_to || ""}`;

    if (isDailyMode) {
        const flatItems = [];
        groups.forEach((g) => {
            (g.items || []).forEach((it) => {
                flatItems.push({ ...it, group_name: g.group_name });
            });
        });
        const stockItems = applyDailyOrder(flatItems.filter((it) => it.stock_type !== "non_stock"), customOrder);
        const nonStockItems = applyDailyOrder(flatItems.filter((it) => it.stock_type === "non_stock"), customOrder);
        let srCounter = 0;
        const renderDailyItemRow = (it) => {
            srCounter += 1;
            return `
                    <tr>
                        <td class="c">${srCounter}</td>
                        <td class="l bold">${escapeHtml(it.item_name)}</td>
                        <td class="c">${escapeHtml(it.uom || "Nos")}</td>
                        <td class="r">${escapeHtml(qty(it.opening_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.inward_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.total_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.issue_quantity))}</td>
                        <td class="r bold">${escapeHtml(qty(it.closing_quantity))}</td>
                        <td class="r">${it.min_level > 0 ? escapeHtml(qty(it.min_level)) : "—"}</td>
                        <td class="r">${it.max_level > 0 ? escapeHtml(qty(it.max_level)) : "—"}</td>
                        <td class="r bold">${it.qty_to_buy > 0 ? escapeHtml(qty(it.qty_to_buy)) : "—"}</td>
                        <td class="r">${escapeHtml(money(it.rate))}</td>
                        <td class="r bold">${escapeHtml(money(it.closing_stock_amount))}</td>
                        <td class="l">${escapeHtml(it.location || "—")}</td>
                        <td class="l">${escapeHtml(it.required_for || "—")}</td>
                    </tr>`;
        };
        const buildSectionHtml = (label, items, cls) =>
            items.length
                ? `<tr class="${cls}"><td></td><td colspan="14" class="l bold">${escapeHtml(label)} (${items.length})</td></tr>` +
                  items.map(renderDailyItemRow).join("")
                : "";
        const dailyRowsHtml = flatItems.length
            ? buildSectionHtml("Stock Item", stockItems, "section-row-stock") +
              buildSectionHtml("Non Stock Item", nonStockItems, "section-row-non-stock") +
              `
                <tr class="total-row">
                    <td class="c"></td>
                    <td class="l bold">Total Closing Stock Amount</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="c">—</td>
                    <td class="r bold">${escapeHtml(money(totals.closing_value))}</td>
                    <td></td>
                    <td></td>
                </tr>`
            : `<tr><td colspan="15" class="c muted" style="padding:18px;">No items selected for Daily Monitoring Stock.</td></tr>`;

        const dailyDocTitle = `Daily_Wise_Report_${report?.date_from || ""}_to_${report?.date_to || ""}`;
        return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(dailyDocTitle)}</title>
<style>
    @page { size: A4 landscape; margin: 7mm 9mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 8px; background: #fff; font-size: 10px; }
    .doc-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 7px; }
    .doc-logo { height: 34px; width: auto; object-fit: contain; }
    .doc-title-block { text-align: center; flex: 1; }
    .doc-title-block h1 { font-size: 15px; margin: 0; font-weight: 800; color: #0f172a; }
    .doc-title-block .subtitle { font-size: 10px; color: #475569; margin: 2px 0 0; }
    .doc-header-spacer { width: 90px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 5px; word-wrap: break-word; overflow-wrap: break-word; font-size: 9px; line-height: 1.25; }
    thead th { background: #0f172a; color: #ffffff; font-weight: 700; text-transform: uppercase; font-size: 8px; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    tr.section-row-stock td { background: #fef3c7 !important; color: #92400e; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; font-size: 9.5px; padding: 5px 6px; }
    tr.section-row-non-stock td { background: #fef3c7 !important; color: #92400e; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; font-size: 9.5px; padding: 5px 6px; }
    tr.total-row td { background: #e2e8f0 !important; font-weight: 700; border-top: 2px solid #64748b; }
    .c { text-align: center; } .l { text-align: left; } .r { text-align: right; } .bold { font-weight: 700; } .muted { color: #64748b; }
    .sig-row { display: flex; justify-content: space-between; gap: 12px; margin-top: 14px; page-break-inside: avoid; }
    .sig-box { flex: 1; text-align: center; }
    .sig-img-wrap { height: 34px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 3px; }
    .sig-img { max-height: 32px; max-width: 130px; object-fit: contain; }
    .sig-blank { height: 32px; }
    .sig-line { border-top: 1px solid #334155; margin: 0 auto 4px; width: 85%; }
    .sig-name { font-size: 10px; font-weight: 700; color: #0f172a; }
    @media print { body { padding: 0; } .no-print { display: none !important; } }
</style>
</head>
<body>
    ${
        titleMode === "pdf"
            ? `<div class="no-print" style="margin-bottom:10px;padding:8px 12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;font-size:11px;color:#1e40af;">
                In the print dialog, choose <b>Save as PDF</b> as the destination to download this report as a PDF file.
               </div>`
            : ""
    }
    <section>
        <div class="doc-header">
            <img src="${jbecLogo}" alt="Logo" class="doc-logo" />
            <div class="doc-title-block">
                <h1>Daily Wise Stock Report</h1>
                <p class="subtitle">${escapeHtml(dateLabel)}</p>
            </div>
            <div class="doc-header-spacer"></div>
        </div>
        <table>
            <thead>
                <tr>
                    <th class="c" style="width:4%;">Sr. No.</th>
                    <th class="l" style="width:14%;">Item Name</th>
                    <th class="c" style="width:5%;">U/M</th>
                    <th class="r" style="width:6%;">Opening Qty</th>
                    <th class="r" style="width:6%;">Inward Qty</th>
                    <th class="r" style="width:6%;">Total Qty</th>
                    <th class="r" style="width:6%;">Issue Qty</th>
                    <th class="r" style="width:6%;">Closing Qty</th>
                    <th class="r" style="width:6%;">Min Level</th>
                    <th class="r" style="width:6%;">Max Level</th>
                    <th class="r" style="width:6%;">Reorder Qty</th>
                    <th class="r" style="width:7%;">Rate</th>
                    <th class="r" style="width:9%;">Closing Amount</th>
                    <th class="l" style="width:6%;">Location</th>
                    <th class="l" style="width:7%;">Required For</th>
                </tr>
            </thead>
            <tbody>${dailyRowsHtml}</tbody>
        </table>
        ${signaturesHtml}
    </section>
</body>
</html>`;
    }

    const summaryRowsHtml = groups.length
        ? groups
              .map(
                  (g) => `
            <tr>
                <td class="c">${escapeHtml(g.sr_no)}</td>
                <td class="l bold">${escapeHtml(g.group_name)}${g.item_count === 0 ? ' <span class="muted">(0 items)</span>' : ""}</td>
                <td class="r">${escapeHtml(money(g.opening_value))}</td>
                <td class="r">${escapeHtml(money(g.inward_value))}</td>
                <td class="r">${escapeHtml(money(g.issue_value))}</td>
                <td class="r bold">${escapeHtml(money(g.closing_value))}</td>
            </tr>`
              )
              .join("")
        : `<tr><td colspan="6" class="c muted" style="padding:18px;">No groups found.</td></tr>`;

    const groupPagesHtml = groups
        .map((g) => {
            const items = g.items || [];
            const rows = items.length
                ? items
                      .map(
                          (it) => `
                    <tr>
                        <td class="c">${escapeHtml(it.sr_no)}</td>
                        <td class="l bold">${escapeHtml(it.item_name)}</td>
                        <td class="c">${escapeHtml(it.uom || "Nos")}</td>
                        <td class="r">${escapeHtml(qty(it.opening_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.inward_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.total_quantity))}</td>
                        <td class="r">${escapeHtml(qty(it.issue_quantity))}</td>
                        <td class="r bold">${escapeHtml(qty(it.closing_quantity))}</td>
                        <td class="r">${escapeHtml(money(it.rate))}</td>
                        <td class="r bold">${escapeHtml(money(it.closing_stock_amount))}</td>
                        <td class="l">${escapeHtml(it.location || "—")}</td>
                        <td class="l">${escapeHtml(it.required_for || "—")}</td>
                    </tr>`
                      )
                      .join("") +
                  `
                    <tr class="total-row">
                        <td class="c"></td>
                        <td class="l bold">Total Closing Stock Amount</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="c">—</td>
                        <td class="r bold">${escapeHtml(money(g.closing_value))}</td>
                        <td></td>
                        <td></td>
                    </tr>`
                : `<tr><td colspan="12" class="c muted" style="padding:18px;">No items in this group.</td></tr>`;

            return `
            <section class="page-break">
                <div class="doc-header">
                    <img src="${jbecLogo}" alt="Logo" class="doc-logo" />
                    <div class="doc-title-block">
                        <h1>Group Wise Item Details — ${escapeHtml(g.group_name)}</h1>
                        <p class="subtitle">${escapeHtml(dateLabel)}</p>
                    </div>
                    <div class="doc-header-spacer"></div>
                </div>
                <table class="detail-table">
                    <thead>
                        <tr>
                            <th class="c" style="width:5%;">Sr. No.</th>
                            <th class="l" style="width:17%;">Item Name</th>
                            <th class="c" style="width:6%;">U/M</th>
                            <th class="r" style="width:8%;">Opening Quantity</th>
                            <th class="r" style="width:8%;">Inward Quantity</th>
                            <th class="r" style="width:8%;">Total Quantity</th>
                            <th class="r" style="width:8%;">Issue Quantity</th>
                            <th class="r" style="width:8%;">Closing Quantity</th>
                            <th class="r" style="width:8%;">Rate</th>
                            <th class="r" style="width:10%;">Closing Stock Amount</th>
                            <th class="l" style="width:7%;">Location</th>
                            <th class="l" style="width:7%;">REQUIRED FOR</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
                ${signaturesHtml}
            </section>`;
        })
        .join("");

    const docTitle = `Group_Wise_Stock_Report_${report.date_from}_to_${report.date_to}`;

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(docTitle)}</title>
<style>
    @page { size: A4 landscape; margin: 7mm 9mm; }
    * { box-sizing: border-box; }
    body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
        color: #0f172a;
        margin: 0;
        padding: 8px;
        background: #fff;
        font-size: 10px;
    }
    .doc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        border-bottom: 2px solid #0f172a;
        padding-bottom: 5px;
        margin-bottom: 7px;
    }
    .doc-logo {
        height: 36px;
        width: auto;
        object-fit: contain;
        flex-shrink: 0;
    }
    .doc-title-block {
        flex: 1;
        text-align: center;
        padding: 0 12px;
    }
    .doc-header-spacer {
        width: 90px;
        flex-shrink: 0;
    }
    h1 { margin: 0; font-size: 15px; font-weight: 700; color: #0f172a; }
    .subtitle { margin: 2px 0 0; font-size: 9.5px; color: #475569; font-weight: 500; }
    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 4px;
    }
    th, td {
        border: 1px solid #cbd5e1;
        padding: 3.5px 6px;
        vertical-align: middle;
        font-size: 10px;
    }
    thead th {
        background: #0f172a;
        color: #ffffff;
        font-weight: 600;
        font-size: 9px;
        text-transform: uppercase;
        letter-spacing: 0.25px;
    }
    .detail-table th, .detail-table td { font-size: 8.5px; padding: 3.5px 4.5px; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .total-row td {
        background: #e2e8f0 !important;
        border-top: 2px solid #64748b;
        font-weight: 700;
    }
    .l { text-align: left; }
    .c { text-align: center; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 700; }
    .muted { color: #64748b; font-weight: 400; font-size: 9px; }
    .page-break { page-break-before: always; break-before: page; padding-top: 2px; }
    .sig-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        gap: 16px;
        margin-top: 10px;
        padding-top: 4px;
        page-break-inside: avoid;
        break-inside: avoid;
    }
    .sig-box {
        flex: 1;
        text-align: center;
        min-width: 120px;
    }
    .sig-img-wrap {
        height: 34px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        margin-bottom: 3px;
    }
    .sig-img {
        max-height: 32px;
        max-width: 130px;
        object-fit: contain;
    }
    .sig-blank {
        height: 32px;
    }
    .sig-line {
        border-top: 1px solid #334155;
        margin: 0 auto 4px;
        width: 85%;
    }
    .sig-name {
        font-size: 10px;
        font-weight: 700;
        color: #0f172a;
    }
    .sig-desig {
        font-size: 9px;
        color: #475569;
    }
    .sig-date {
        font-size: 8px;
        color: #64748b;
        margin-top: 1px;
    }
    @media print {
        body { padding: 0; }
        .no-print { display: none !important; }
    }
</style>
</head>
<body>
    ${
        titleMode === "pdf"
            ? `<div class="no-print" style="margin-bottom:10px;padding:8px 12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;font-size:11px;color:#1e40af;">
                In the print dialog, choose <b>Save as PDF</b> as the destination to download this report as a PDF file (Summary on Page 1, followed by each Group on a separate page).
               </div>`
            : ""
    }
    <section>
        <div class="doc-header">
            <img src="${jbecLogo}" alt="Logo" class="doc-logo" />
            <div class="doc-title-block">
                <h1>Group Wise Stock Summary Report</h1>
                <p class="subtitle">${escapeHtml(dateLabel)}</p>
            </div>
            <div class="doc-header-spacer"></div>
        </div>
        <table>
            <thead>
                <tr>
                    <th class="c" style="width:8%;">Sr. No.</th>
                    <th class="l" style="width:36%;">Item Group Name</th>
                    <th class="r" style="width:14%;">Opening Stock Value</th>
                    <th class="r" style="width:14%;">Inward Value</th>
                    <th class="r" style="width:14%;">Issue Value</th>
                    <th class="r" style="width:14%;">Closing Stock Value</th>
                </tr>
            </thead>
            <tbody>
                ${summaryRowsHtml}
                <tr class="total-row">
                    <td></td>
                    <td class="l bold">Grand Total</td>
                    <td class="r bold">${escapeHtml(money(totals.opening_value))}</td>
                    <td class="r bold">${escapeHtml(money(totals.inward_value))}</td>
                    <td class="r bold">${escapeHtml(money(totals.issue_value))}</td>
                    <td class="r bold">${escapeHtml(money(totals.closing_value))}</td>
                </tr>
            </tbody>
        </table>
        ${signaturesHtml}
    </section>
    ${groupPagesHtml}
</body>
</html>`;
}

function triggerIframePrint(html, frameId = "_group_stock_print_iframe") {
    let iframe = document.getElementById(frameId);
    if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = frameId;
        iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;";
        document.body.appendChild(iframe);
    }
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
    }, 300);
}

function SummaryStatCard({ label, value, subtext, icon: Icon, colorClass }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${colorClass}`}>
                    <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                    <p className="mt-0.5 truncate text-xl font-bold tabular-nums text-slate-900">{value}</p>
                    {subtext ? <p className="mt-0.5 text-xs text-slate-500">{subtext}</p> : null}
                </div>
            </div>

        </div>
    );
}

function SignatureFooter({ signatories = [], monthKey }) {
    if (!signatories || signatories.length === 0) return null;
    const base = apiBase();
    return (
        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Authorized Signatories ({monthKey})
                </span>
                <span className="text-[11px] text-slate-400">
                    Signatures appear only after independent verification by each configured User ID
                </span>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 pt-2">
                {signatories.map((sig) => {
                    const imgSrc = sig.signature_data_uri || (sig.signature_url ? `${base}${sig.signature_url}` : "");
                    return (
                        <div key={sig.id} className="flex flex-col items-center text-center">
                            <div className="flex h-12 w-full items-end justify-center pb-1">
                                {sig.is_verified && imgSrc ? (
                                    <img
                                        src={imgSrc}
                                        alt={sig.designation}
                                        className="max-h-11 max-w-[140px] object-contain"
                                    />
                                ) : (
                                    <span className="text-[10px] italic text-slate-300 select-none">
                                        &nbsp;
                                    </span>
                                )}
                            </div>
                            <div className="w-4/5 border-t border-slate-400 pt-1.5">
                                <p className="text-xs font-bold text-slate-900">{sig.designation}</p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default function GroupWiseStockReport({ mode = "group", admin = false }) {
    const isDailyMode = mode === "daily";
    const { user } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);
    const isAdmin = Boolean(admin || isSuperAdmin || user?.role === "admin" || user?.role === "Store Admin");
    const queryClient = useQueryClient();
    const [dateFrom, setDateFrom] = useState(isDailyMode ? todayISO : monthStartISO);
    const [dateTo, setDateTo] = useState(todayISO);
    const [groupFilter, setGroupFilter] = useState("all");
    const [itemFilter, setItemFilter] = useState("all");
    const [activeGroupName, setActiveGroupName] = useState(null);
    const [searchText, setSearchText] = useState("");
    const [exportingExcel, setExportingExcel] = useState(false);

    // Daily Wise Report Admin Item Selection & Min/Max Levels Dialog state
    const [configOpen, setConfigOpen] = useState(false);
    const [configActiveGroup, setConfigActiveGroup] = useState("");
    const [configItemSearch, setConfigItemSearch] = useState("");
    const [draftSelected, setDraftSelected] = useState({});
    const [draftStockTypes, setDraftStockTypes] = useState({});
    const [levelsOpen, setLevelsOpen] = useState(false);
    const [levelsSearch, setLevelsSearch] = useState("");
    const [draftLevels, setDraftLevels] = useState({});

    // Daily Monitoring Stock custom item ordering state
    const [dailyItemOrder, setDailyItemOrder] = useState(() => loadSavedDailyOrder());
    const [draggedDailyKey, setDraggedDailyKey] = useState(null);
    const [dragOverDailyKey, setDragOverDailyKey] = useState(null);

    const persistDailyOrder = (nextOrder) => {
        setDailyItemOrder(nextOrder);
        if (typeof window !== "undefined") {
            try {
                window.localStorage.setItem(DAILY_ORDER_STORAGE_KEY, JSON.stringify(nextOrder));
            } catch {
                // ignore storage quota errors
            }
        }
    };

    const moveDailyItem = (sectionItems, fromIndex, toIndex) => {
        if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= sectionItems.length) return;
        const reorderedSection = [...sectionItems];
        const [moved] = reorderedSection.splice(fromIndex, 1);
        reorderedSection.splice(toIndex, 0, moved);
        const reorderedKeys = reorderedSection.map(getDailyItemKey);
        const sectionKeySet = new Set(reorderedKeys);
        const preservedOtherKeys = dailyItemOrder.filter((k) => !sectionKeySet.has(k));
        persistDailyOrder([...reorderedKeys, ...preservedOtherKeys]);
    };

    const resetDailyOrder = () => {
        setDailyItemOrder([]);
        if (typeof window !== "undefined") {
            try {
                window.localStorage.removeItem(DAILY_ORDER_STORAGE_KEY);
            } catch {
                // ignore
            }
        }
        toast.success("Item order reset to default.");
    };

    const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

    const queryParams = useMemo(
        () => ({
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
            group: groupFilter !== "all" ? groupFilter : undefined,
            ...(isDailyMode ? { daily_only: true } : {}),
        }),
        [dateFrom, dateTo, groupFilter, isDailyMode]
    );

    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ["store-group-wise-stock-report", isDailyMode ? "daily" : "group", queryParams],
        queryFn: () => fetchStoreGroupWiseStockReport(queryParams),
        enabled: !invalidRange,
        staleTime: 0,
        refetchOnMount: "always",
    });

    const { data: dailyConfig } = useQuery({
        queryKey: ["store-daily-wise-config"],
        queryFn: fetchDailyWiseReportConfig,
        enabled: isDailyMode,
    });

    const { data: allCatalogData, isLoading: loadingCatalog } = useQuery({
        queryKey: ["store-group-wise-stock-report", "all-for-daily-config"],
        queryFn: () => fetchStoreGroupWiseStockReport({ date_from: todayISO(), date_to: todayISO() }),
        enabled: isDailyMode && configOpen,
    });

    const saveDailyConfigMut = useMutation({
        mutationFn: updateDailyWiseReportConfig,
        onSuccess: () => {
            toast.success("Daily Monitoring Stock settings saved.");
            queryClient.invalidateQueries({ queryKey: ["store-daily-wise-config"] });
            queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report", "daily"] });
            setConfigOpen(false);
            setLevelsOpen(false);
        },
        onError: (err) => toast.error(err?.message || "Failed to save configuration."),
    });

    useEffect(() => {
        if (!levelsOpen) return;
        const savedLevels = dailyConfig?.item_levels || {};
        const nextDraft = {};
        Object.entries(savedLevels).forEach(([k, v]) => {
            if (v && typeof v === "object") {
                nextDraft[k] = {
                    min_level: v.min_level ? String(v.min_level) : "",
                    max_level: v.max_level ? String(v.max_level) : "",
                    qty_to_buy: v.qty_to_buy ? String(v.qty_to_buy) : "",
                };
            }
        });
        setDraftLevels(nextDraft);
        setLevelsSearch("");
    }, [levelsOpen, dailyConfig]);

    const catalogGroups = allCatalogData?.groups || [];

    useEffect(() => {
        if (!configOpen) return;
        const saved = dailyConfig?.selected_groups || {};
        const normalized = {};
        Object.entries(saved).forEach(([gName, items]) => {
            if (Array.isArray(items) && items.length > 0) {
                normalized[gName] = [...items];
            }
        });
        setDraftSelected(normalized);
        const savedTypes = dailyConfig?.item_stock_types || {};
        const normalizedTypes = {};
        Object.entries(savedTypes).forEach(([k, v]) => {
            if (k) normalizedTypes[k] = v === "non_stock" ? "non_stock" : "stock";
        });
        setDraftStockTypes(normalizedTypes);
        setConfigItemSearch("");
    }, [configOpen, dailyConfig]);

    useEffect(() => {
        if (configOpen && !configActiveGroup && catalogGroups.length > 0) {
            setConfigActiveGroup(catalogGroups[0].group_name);
        }
    }, [configOpen, configActiveGroup, catalogGroups]);

    const openConfigDialog = () => {
        setConfigOpen(true);
    };

    const toggleConfigItem = (groupName, itemName) => {
        setDraftSelected((prev) => {
            const current = prev[groupName] || [];
            const exists = current.includes(itemName);
            const nextList = exists ? current.filter((x) => x !== itemName) : [...current, itemName];
            if (nextList.length === 0) {
                const { [groupName]: _, ...rest } = prev;
                return rest;
            }
            return { ...prev, [groupName]: nextList };
        });
    };

    const selectAllInConfigGroup = (groupObj) => {
        if (!groupObj) return;
        const allNames = (groupObj.items || []).map((it) => it.item_name).filter(Boolean);
        setDraftSelected((prev) => ({ ...prev, [groupObj.group_name]: allNames }));
    };

    const clearConfigGroup = (groupName) => {
        setDraftSelected((prev) => {
            const { [groupName]: _, ...rest } = prev;
            return rest;
        });
    };

    const availableGroups = data?.available_groups || [];
    const allGroups = data?.groups || [];
    const verification = data?.verification || null;
    const signatories = verification?.signatories || [];
    const monthKey = isDailyMode
        ? (verification?.report_date || data?.date_to || dateTo || todayISO())
        : (verification?.month_key || (data?.date_to || dateTo || todayISO()).slice(0, 7));

    const verifyMut = useMutation({
        mutationFn: () => (isDailyMode ? verifyDailyWiseReport(monthKey) : verifyStoreGroupStockReport(monthKey)),
        onSuccess: () => {
            toast.success(`Report verified for ${monthKey}.`);
            queryClient.invalidateQueries({ queryKey: ["store-group-wise-stock-report"] });
            queryClient.invalidateQueries({ queryKey: ["store-report-verification-status"] });
            queryClient.invalidateQueries({ queryKey: ["store-report-verification-history"] });
        },
        onError: (err) => toast.error(err?.message || "Verification failed."),
    });
    const totals = data?.overall_totals || {
        total_groups: 0,
        total_items: 0,
        opening_value: 0,
        inward_value: 0,
        issue_value: 0,
        closing_value: 0,
    };

    const filteredSummaryGroups = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        if (!q) return allGroups;
        return allGroups.filter(
            (g) =>
                g.group_name.toLowerCase().includes(q) ||
                (g.items || []).some((it) => `${it.item_name} ${it.location} ${it.required_for}`.toLowerCase().includes(q))
        );
    }, [allGroups, searchText]);

    const activeGroup = useMemo(() => {
        if (!activeGroupName) return null;
        return allGroups.find((g) => g.group_name.toLowerCase() === activeGroupName.toLowerCase()) || null;
    }, [allGroups, activeGroupName]);

    const availableGroupItems = useMemo(() => {
        if (!activeGroup) return [];
        const names = new Set((activeGroup.items || []).map((it) => (it.item_name || "").trim()).filter(Boolean));
        return Array.from(names).sort((a, b) => a.localeCompare(b));
    }, [activeGroup]);

    const allDailyItems = useMemo(() => {
        if (!isDailyMode) return [];
        const q = searchText.trim().toLowerCase();
        const rows = [];
        allGroups.forEach((g) => {
            if (activeGroup && g.group_name.toLowerCase() !== activeGroup.group_name.toLowerCase()) return;
            (g.items || []).forEach((it) => {
                if (activeGroup && itemFilter !== "all" && (it.item_name || "").trim() !== itemFilter) return;
                if (q && !`${g.group_name} ${it.item_name} ${it.uom} ${it.location} ${it.required_for}`.toLowerCase().includes(q)) return;
                rows.push({ ...it, group_name: g.group_name });
            });
        });
        return rows;
    }, [isDailyMode, allGroups, activeGroup, itemFilter, searchText]);

    const { stockDailyItems, nonStockDailyItems } = useMemo(() => {
        const stock = [];
        const nonStock = [];
        allDailyItems.forEach((it) => {
            if (it.stock_type === "non_stock") {
                nonStock.push(it);
            } else {
                stock.push(it);
            }
        });
        return {
            stockDailyItems: applyDailyOrder(stock, dailyItemOrder),
            nonStockDailyItems: applyDailyOrder(nonStock, dailyItemOrder),
        };
    }, [allDailyItems, dailyItemOrder]);

    const filteredDetailItems = useMemo(() => {
        if (!activeGroup) return [];
        let items = activeGroup.items || [];
        if (itemFilter !== "all") {
            items = items.filter((it) => (it.item_name || "").trim() === itemFilter);
        }
        const q = searchText.trim().toLowerCase();
        if (!q) return items;
        return items.filter((it) =>
            `${it.item_name} ${it.uom} ${it.location} ${it.required_for}`.toLowerCase().includes(q)
        );
    }, [activeGroup, itemFilter, searchText]);

    const handleDownloadExcel = async () => {
        if (invalidRange) {
            toast.error("Date From cannot be after Date To.");
            return;
        }
        try {
            setExportingExcel(true);
            await exportStoreGroupWiseStockExcel(queryParams);
            toast.success("Excel report downloaded.");
        } catch (err) {
            toast.error(err?.message || "Failed to export Excel.");
        } finally {
            setExportingExcel(false);
        }
    };

    const handleDownloadPdf = async () => {
        if (!data || invalidRange) {
            toast.error("Report data is not ready yet.");
            return;
        }
        const fresh = await refetch();
        const latestData = fresh?.data || data;
        const html = buildPrintableHtml(latestData, "pdf", isDailyMode, dailyItemOrder);
        triggerIframePrint(html, "_group_stock_pdf_iframe");
        toast.info("Choose 'Save as PDF' in the print dialog to download the PDF.");
    };

    const handlePrintReport = async () => {
        if (!data || invalidRange) {
            toast.error("Report data is not ready yet.");
            return;
        }
        const fresh = await refetch();
        const latestData = fresh?.data || data;
        const html = buildPrintableHtml(latestData, "print", isDailyMode, dailyItemOrder);
        triggerIframePrint(html, "_group_stock_print_iframe");
    };

    const handleShowAllGroups = () => {
        setGroupFilter("all");
        setItemFilter("all");
        setActiveGroupName(null);
        setSearchText("");
    };

    const isSummaryView = !activeGroup;

    const handleSelectSummary = () => {
        setActiveGroupName(null);
        setGroupFilter("all");
        setItemFilter("all");
        setSearchText("");
    };

    const handleSelectGroup = (gName) => {
        setActiveGroupName(gName);
        setGroupFilter("all");
        setItemFilter("all");
        setSearchText("");
    };

    return (
        <div className="p-4 sm:p-5">
            <div className="flex flex-col md:flex-row gap-5 items-stretch md:h-[calc(100vh-9rem)] md:min-h-[580px]">
                {/* ── Left Sidebar: Matching Marketing ITEM CATEGORIES layout (hidden in Daily Wise Report) ── */}
                {!isDailyMode && (
                <aside className="w-full md:w-72 lg:w-80 shrink-0 rounded-xl border border-slate-200/80 bg-white shadow-sm overflow-hidden flex flex-col md:h-full">
                    <div className="bg-[#8B0000] text-white px-4 py-3 font-bold text-sm tracking-wide flex items-center gap-2 shrink-0">
                        <Boxes className="h-5 w-5" />
                        ITEM CATEGORIES
                    </div>

                    <div className="overflow-y-auto flex-1 min-h-0 p-2 space-y-1 max-h-72 md:max-h-none">
                        <button
                            type="button"
                            onClick={handleSelectSummary}
                            className={`w-full text-left px-3 py-2.5 rounded-md text-sm font-semibold flex items-center justify-between transition-colors ${
                                isSummaryView
                                    ? "bg-[#8B0000] text-white shadow-sm"
                                    : "text-slate-700 hover:bg-slate-100"
                            }`}
                        >
                            <span className="truncate pr-2 flex items-center gap-2">
                                <ClipboardList className="h-4 w-4 shrink-0" />
                                Summary
                            </span>
                            <span className={`text-[10px] whitespace-nowrap ${isSummaryView ? "text-red-100" : "text-slate-400"}`}>
                                {allGroups.length} {allGroups.length === 1 ? "group" : "groups"}
                            </span>
                        </button>

                        <div className="h-px bg-slate-100 my-1" />

                        {allGroups.map((g) => {
                            const isSelected = Boolean(
                                activeGroup && activeGroup.group_name.toLowerCase() === g.group_name.toLowerCase()
                            );
                            return (
                                <button
                                    key={g.group_name}
                                    type="button"
                                    onClick={() => handleSelectGroup(g.group_name)}
                                    className={`w-full text-left px-3 py-2.5 rounded-md text-sm font-semibold flex items-center justify-between transition-colors ${
                                        isSelected
                                            ? "bg-[#8B0000] text-white shadow-sm"
                                            : "text-slate-700 hover:bg-slate-100"
                                    }`}
                                >
                                    <span className="truncate pr-2">{g.group_name}</span>
                                    <span
                                        className={`text-[10px] whitespace-nowrap ${
                                            isSelected ? "text-red-100" : "text-slate-400"
                                        }`}
                                    >
                                        {g.item_count} {g.item_count === 1 ? "item" : "items"}
                                    </span>
                                </button>
                            );
                        })}

                        {!isLoading && allGroups.length === 0 ? (
                            <p className="px-3 py-6 text-center text-xs text-slate-400">No item groups found.</p>
                        ) : null}
                    </div>

                    {/* Sidebar Bottom Summary Box */}
                    <div className="bg-slate-50 border-t border-slate-200 p-4 shrink-0">
                        <h4 className="text-xs font-bold text-slate-800 mb-2.5 flex items-center gap-1.5">
                            <ClipboardList className="h-3.5 w-3.5 text-[#8B0000]" />
                            {totals.total_groups} {totals.total_groups === 1 ? "Group" : "Groups"} Summary
                        </h4>
                        <div className="space-y-1.5 text-xs">
                            <div className="flex justify-between items-center">
                                <span className="text-slate-500 font-medium">Opening Value:</span>
                                <span className="font-bold tabular-nums text-slate-800">{money(totals.opening_value)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-slate-500 font-medium">Inward Value:</span>
                                <span className="font-bold tabular-nums text-emerald-700">{money(totals.inward_value)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-slate-500 font-medium">Issue Value:</span>
                                <span className="font-bold tabular-nums text-amber-700">{money(totals.issue_value)}</span>
                            </div>
                            <div className="h-px bg-slate-200 my-1.5" />
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-700 font-bold">Closing Value:</span>
                                <span className="font-bold tabular-nums text-emerald-700">{money(totals.closing_value)}</span>
                            </div>
                        </div>
                    </div>
                </aside>
                )}

                {/* ── Right Main Panel (scrolls upward as a single area, matching Marketing) ── */}
                <div className="flex-1 min-w-0 w-full flex flex-col gap-4 md:h-full md:overflow-y-auto pr-1 pb-6">
                    {/* Header & Export Toolbar */}
                    <div className="shrink-0 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                {activeGroup ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleSelectSummary}
                                        className="h-8 gap-1.5 border-slate-300 text-slate-700"
                                    >
                                        <ArrowLeft className="h-3.5 w-3.5" />
                                        Summary
                                    </Button>
                                ) : null}
                                <h2 className="text-lg sm:text-xl font-bold text-slate-900 whitespace-nowrap">
                                    {isDailyMode
                                        ? (activeGroup ? `${activeGroup.group_name} — Daily Monitoring Stock` : "Daily Monitoring Stock")
                                        : (activeGroup ? `${activeGroup.group_name} — Item Details` : "Item Group Summary")}
                                </h2>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                                {isDailyMode
                                    ? (activeGroup
                                        ? `Daily stock items for "${activeGroup.group_name}" (${data?.date_from || dateFrom} to ${data?.date_to || dateTo})`
                                        : "Daily stock report for admin-selected groups and items.")
                                    : (activeGroup
                                        ? `Individual items for "${activeGroup.group_name}" (${data?.date_from || dateFrom} to ${data?.date_to || dateTo})`
                                        : "Consolidated stock values across all item groups. Select any group from the left panel or table to view item details.")}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            {isDailyMode && (
                                <select
                                    value={activeGroup?.group_name || ""}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (!val) handleSelectSummary();
                                        else handleSelectGroup(val);
                                    }}
                                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 outline-none transition focus:border-[#8B0000] focus:ring-1 focus:ring-[#8B0000]/30 max-w-[240px]"
                                    aria-label="Item Category"
                                    title="Filter by Item Category"
                                >
                                    <option value="">
                                        All Categories / Summary ({allGroups.length} {allGroups.length === 1 ? "group" : "groups"})
                                    </option>
                                    {allGroups.map((g) => (
                                        <option key={g.group_name} value={g.group_name}>
                                            {g.group_name} ({g.item_count} {g.item_count === 1 ? "item" : "items"})
                                        </option>
                                    ))}
                                </select>
                            )}
                            {isDailyMode && isAdmin && (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={openConfigDialog}
                                        className="h-8 px-2.5 text-xs whitespace-nowrap gap-1 border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100"
                                    >
                                        <SlidersHorizontal className="h-3.5 w-3.5" />
                                        Select Items
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setLevelsOpen(true)}
                                        className="h-8 px-2.5 text-xs whitespace-nowrap gap-1 border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100"
                                    >
                                        <SlidersHorizontal className="h-3.5 w-3.5" />
                                        Min / Max Levels
                                    </Button>
                                </>
                            )}
                            {!isDailyMode && (
                            <Button
                                type="button"
                                size="sm"
                                variant={verification?.current_user_verified ? "outline" : "default"}
                                disabled={!verification?.can_verify || verifyMut.isPending || invalidRange}
                                title={verification?.verify_lock_reason || `Verify report for ${monthKey}`}
                                onClick={() => verifyMut.mutate()}
                                className={`h-8 px-2.5 text-xs whitespace-nowrap gap-1 ${
                                    verification?.current_user_verified
                                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-50"
                                        : verification?.can_verify
                                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                        : "bg-slate-200 text-slate-500 hover:bg-slate-200"
                                }`}
                            >
                                {verification?.current_user_verified ? (
                                    <>
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Verified ({monthKey})
                                    </>
                                ) : !verification?.can_verify ? (
                                    <>
                                        <Lock className="h-3.5 w-3.5" />
                                        Verify Locked
                                    </>
                                ) : (
                                    <>
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                        {verifyMut.isPending ? "Verifying..." : `Verify (${monthKey})`}
                                    </>
                                )}
                            </Button>
                            )}

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => refetch()}
                                disabled={isFetching || invalidRange}
                                className="h-8 px-2.5 text-xs whitespace-nowrap gap-1"
                            >
                                <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                                Refresh
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleDownloadPdf}
                                disabled={isLoading || !data || invalidRange}
                                className="h-8 px-2.5 text-xs whitespace-nowrap gap-1 border-rose-200 text-rose-700 hover:bg-rose-50"
                            >
                                <FileText className="h-3.5 w-3.5" />
                                Download PDF
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleDownloadExcel}
                                disabled={isLoading || exportingExcel || !data || invalidRange}
                                className="h-8 px-2.5 text-xs whitespace-nowrap gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            >
                                {exportingExcel ? (
                                    <Download className="h-3.5 w-3.5 animate-pulse" />
                                ) : (
                                    <FileSpreadsheet className="h-3.5 w-3.5" />
                                )}
                                {exportingExcel ? "Exporting..." : "Download Excel"}
                            </Button>
                        </div>
                    </div>

                    {/* Filters Bar */}
                    <div className="shrink-0 flex flex-wrap items-end gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 w-[132px]">
                            Date From
                            <input
                                type="date"
                                value={dateFrom}
                                max={dateTo || undefined}
                                onChange={(e) => setDateFrom(e.target.value)}
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                            />
                        </label>

                        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 w-[132px]">
                            Date To
                            <input
                                type="date"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(e) => setDateTo(e.target.value)}
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                            />
                        </label>

                        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 w-[175px]">
                            Group Name
                            <select
                                value={activeGroup ? activeGroup.group_name : "all"}
                                onChange={(e) => {
                                    const next = e.target.value;
                                    if (next === "all") {
                                        handleSelectSummary();
                                    } else {
                                        handleSelectGroup(next);
                                    }
                                }}
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                            >
                                <option value="all">All Groups (Summary)</option>
                                {availableGroups.map((g) => (
                                    <option key={g} value={g}>
                                        {g}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 w-[185px]">
                            Item Name
                            <select
                                value={activeGroup ? itemFilter : "all"}
                                disabled={!activeGroup}
                                onChange={(e) => setItemFilter(e.target.value)}
                                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                            >
                                <option value="all">{activeGroup ? "All Items" : "Select group first"}</option>
                                {availableGroupItems.map((itemName) => (
                                    <option key={itemName} value={itemName}>
                                        {itemName}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <div className="flex items-end">
                            <Button
                                type="button"
                                variant={isSummaryView ? "default" : "outline"}
                                size="sm"
                                onClick={handleShowAllGroups}
                                className="h-9 px-3 gap-1.5 whitespace-nowrap"
                            >
                                <Layers className="h-3.5 w-3.5" />
                                All Groups
                            </Button>
                        </div>

                        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 flex-1 min-w-[160px]">
                            Search
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchText}
                                    onChange={(e) => setSearchText(e.target.value)}
                                    placeholder={activeGroup ? "Search item, location..." : "Search group or item..."}
                                    className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900"
                                />
                            </div>
                        </label>
                    </div>

                    {invalidRange ? (
                        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>Date From cannot be later than Date To. Please select a valid date range.</span>
                        </div>
                    ) : null}

                    {error ? (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                            <div className="flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{error.message || "Failed to load Group Wise Stock Report."}</span>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>
                                Retry
                            </Button>
                        </div>
                    ) : null}

                    {/* Monthly Verification Window & Signatory Status Bar */}
                    {verification ? (
                        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-700">
                                    Month: <span className="text-slate-900">{monthKey}</span>
                                </span>
                                <span className="text-slate-300">|</span>
                                <span className="text-slate-600">
                                    {verification.is_current_user_signatory ? "Your Window: " : "Default Window: "}
                                    Day <strong>{verification.effective_window?.start_day ?? verification.date_config?.start_day ?? 1}</strong> to{" "}
                                    <strong>{verification.effective_window?.end_day ?? verification.date_config?.end_day ?? 6}</strong>
                                </span>
                                <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                        verification.is_window_open
                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                            : "border-amber-200 bg-amber-50 text-amber-700"
                                    }`}
                                >
                                    {verification.is_window_open ? "Window Open" : "Window Closed"}
                                </span>
                            </div>

                            {signatories.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {signatories.map((s) => (
                                        <span
                                            key={s.id}
                                            title={`Window: Day ${s.effective_start_day ?? 1} to ${s.effective_end_day ?? 6}`}
                                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                                s.is_verified
                                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                                    : "border-slate-200 bg-slate-50 text-slate-500"
                                            }`}
                                        >
                                            {s.is_verified ? <CheckCircle2 className="h-3 w-3" /> : <Lock className="h-2.5 w-2.5" />}
                                            {s.designation}
                                            {s.employee_name ? ` (${s.employee_name})` : ""}
                                            {s.is_custom_window ? ` · ${s.effective_start_day}-${s.effective_end_day}` : ""}
                                        </span>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {/* Top Stat Cards */}
                    {isSummaryView ? (
                        <div className="shrink-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <SummaryStatCard
                                label="Opening Stock Value"
                                value={money(totals.opening_value)}
                                subtext={`Before ${data?.date_from || dateFrom}`}
                                icon={Boxes}
                                colorClass="bg-slate-100 text-slate-700"
                            />
                            <SummaryStatCard
                                label="Inward Value"
                                value={money(totals.inward_value)}
                                subtext="Received in selected period"
                                icon={TrendingUp}
                                colorClass="bg-emerald-50 text-emerald-700"
                            />
                            <SummaryStatCard
                                label="Issue Value"
                                value={money(totals.issue_value)}
                                subtext="Issued in selected period"
                                icon={TrendingDown}
                                colorClass="bg-amber-50 text-amber-700"
                            />
                            <SummaryStatCard
                                label="Closing Stock Value"
                                value={money(totals.closing_value)}
                                subtext={`${totals.total_groups} Groups · ${totals.total_items} Items`}
                                icon={Wallet}
                                colorClass="bg-red-50 text-[#8B0000]"
                            />
                        </div>
                    ) : (
                        <div className="shrink-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <SummaryStatCard
                                label="Group Opening Value"
                                value={money(activeGroup.opening_value)}
                                subtext={`Before ${data?.date_from || dateFrom}`}
                                icon={Boxes}
                                colorClass="bg-slate-100 text-slate-700"
                            />
                            <SummaryStatCard
                                label="Group Inward Value"
                                value={money(activeGroup.inward_value)}
                                subtext="Received in selected period"
                                icon={TrendingUp}
                                colorClass="bg-emerald-50 text-emerald-700"
                            />
                            <SummaryStatCard
                                label="Group Issue Value"
                                value={money(activeGroup.issue_value)}
                                subtext="Issued in selected period"
                                icon={TrendingDown}
                                colorClass="bg-amber-50 text-amber-700"
                            />
                            <SummaryStatCard
                                label="Group Closing Value"
                                value={money(activeGroup.closing_value)}
                                subtext={`${activeGroup.item_count} ${activeGroup.item_count === 1 ? "Item" : "Items"}`}
                                icon={Wallet}
                                colorClass="bg-red-50 text-[#8B0000]"
                            />
                        </div>
                    )}

                    {/* Loading / Summary Table / Detail Table */}
                    {isLoading && !invalidRange ? (
                        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                            Loading Group Wise Stock Report...
                        </div>
                    ) : isDailyMode && isSummaryView ? (
                        <div className="shrink-0 flex flex-col gap-3">
                            <div className="shrink-0 flex flex-col max-h-[calc(100vh-14rem)] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                                <div className="shrink-0 bg-[#0F172A] text-white px-4 py-3 flex items-center justify-between">
                                    <div className="flex items-center gap-2 font-bold text-sm tracking-wide uppercase">
                                        <Boxes className="h-4 w-4 text-slate-300" />
                                        Daily Monitoring Stock — All Selected Items
                                    </div>
                                    <div className="flex items-center gap-3">
                                        {dailyItemOrder.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={resetDailyOrder}
                                                className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 transition-colors"
                                                title="Reset custom item order to default"
                                            >
                                                <RotateCcw className="h-3 w-3" />
                                                Reset Order
                                            </button>
                                        )}
                                        <span className="text-xs text-slate-300">
                                            {allDailyItems.length} {allDailyItems.length === 1 ? "Item" : "Items"} across {allGroups.length} {allGroups.length === 1 ? "Group" : "Groups"}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
                                    <table data-store-native-sno="true" className="w-full min-w-[2650px] text-sm">
                                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-700 shadow-[0_1px_0_0_#e2e8f0]">
                                            <tr>
                                                <th className="min-w-[90px] whitespace-nowrap px-3 py-3.5 text-center">Sr. No.</th>
                                                <th className="min-w-[360px] whitespace-nowrap px-4 py-3.5 text-left">Item Name</th>
                                                <th className="min-w-[100px] whitespace-nowrap px-4 py-3.5 text-center">U/M</th>
                                                <th className="min-w-[205px] whitespace-nowrap px-4 py-3.5 text-right">Opening Quantity</th>
                                                <th className="min-w-[200px] whitespace-nowrap px-4 py-3.5 text-right">Inward Quantity</th>
                                                <th className="min-w-[190px] whitespace-nowrap px-4 py-3.5 text-right">Total Quantity</th>
                                                <th className="min-w-[190px] whitespace-nowrap px-4 py-3.5 text-right">Issue Quantity</th>
                                                <th className="min-w-[205px] whitespace-nowrap px-4 py-3.5 text-right">Closing Quantity</th>
                                                <th className="min-w-[135px] whitespace-nowrap px-4 py-3.5 text-right">Min Level</th>
                                                <th className="min-w-[135px] whitespace-nowrap px-4 py-3.5 text-right">Max Level</th>
                                                <th className="min-w-[145px] whitespace-nowrap px-4 py-3.5 text-right">Reorder Qty</th>
                                                <th className="min-w-[125px] whitespace-nowrap px-4 py-3.5 text-right">Rate</th>
                                                <th className="min-w-[260px] whitespace-nowrap px-4 py-3.5 text-right">Closing Stock Amount</th>
                                                <th className="min-w-[195px] whitespace-nowrap px-4 py-3.5 text-left">Location</th>
                                                <th className="min-w-[185px] whitespace-nowrap px-4 py-3.5 text-left">Required For</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {allDailyItems.length > 0 ? (
                                                (() => {
                                                    let srCounter = 0;
                                                    const renderDailyRow = (it, idx, sectionItems) => {
                                                        srCounter += 1;
                                                        const itemKey = getDailyItemKey(it);
                                                        const isDragging = draggedDailyKey === itemKey;
                                                        const isDragOver = dragOverDailyKey === itemKey && draggedDailyKey && draggedDailyKey !== itemKey;
                                                        return (
                                                            <tr
                                                                key={itemKey || `${it.group_name}-${it.id || idx}`}
                                                                draggable
                                                                onDragStart={(e) => {
                                                                    setDraggedDailyKey(itemKey);
                                                                    e.dataTransfer.effectAllowed = "move";
                                                                    e.dataTransfer.setData("text/plain", itemKey);
                                                                }}
                                                                onDragOver={(e) => {
                                                                    if (!draggedDailyKey || draggedDailyKey === itemKey) return;
                                                                    const draggedInSection = sectionItems.some((x) => getDailyItemKey(x) === draggedDailyKey);
                                                                    if (!draggedInSection) return;
                                                                    e.preventDefault();
                                                                    e.dataTransfer.dropEffect = "move";
                                                                    if (dragOverDailyKey !== itemKey) setDragOverDailyKey(itemKey);
                                                                }}
                                                                onDragLeave={() => {
                                                                    if (dragOverDailyKey === itemKey) setDragOverDailyKey(null);
                                                                }}
                                                                onDrop={(e) => {
                                                                    e.preventDefault();
                                                                    const fromIdx = sectionItems.findIndex((x) => getDailyItemKey(x) === draggedDailyKey);
                                                                    if (fromIdx !== -1 && fromIdx !== idx) {
                                                                        moveDailyItem(sectionItems, fromIdx, idx);
                                                                    }
                                                                    setDraggedDailyKey(null);
                                                                    setDragOverDailyKey(null);
                                                                }}
                                                                onDragEnd={() => {
                                                                    setDraggedDailyKey(null);
                                                                    setDragOverDailyKey(null);
                                                                }}
                                                                className={`transition-colors ${
                                                                    isDragging
                                                                        ? "opacity-50 bg-slate-100"
                                                                        : isDragOver
                                                                          ? "bg-blue-50 outline outline-2 -outline-offset-2 outline-blue-400"
                                                                          : "hover:bg-slate-50/90"
                                                                }`}
                                                            >
                                                                <td className="px-2 py-3 text-center font-medium text-slate-500">
                                                                    <div className="inline-flex items-center justify-center gap-1.5">
                                                                        <span
                                                                            className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700"
                                                                            title="Drag to reorder"
                                                                        >
                                                                            <GripVertical className="h-3.5 w-3.5" />
                                                                        </span>
                                                                        <span className="min-w-[22px] text-center tabular-nums">{srCounter}</span>
                                                                    </div>
                                                                </td>
                                                                <td className="px-4 py-3 font-semibold text-slate-900">{it.item_name}</td>
                                                                <td className="px-4 py-3 text-center">
                                                                    <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                                                        {it.uom}
                                                                    </span>
                                                                </td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{qty(it.opening_quantity)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">{qty(it.inward_quantity)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-800 font-semibold">{qty(it.total_quantity)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-medium">{qty(it.issue_quantity)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-950 font-bold">{qty(it.closing_quantity)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{it.min_level > 0 ? qty(it.min_level) : "—"}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{it.max_level > 0 ? qty(it.max_level) : "—"}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-bold">
                                                                    {it.qty_to_buy > 0 ? (
                                                                        <span className="rounded bg-rose-50 px-2.5 py-0.5 text-rose-700 border border-rose-200">
                                                                            {qty(it.qty_to_buy)}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-slate-400">—</span>
                                                                    )}
                                                                </td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{money(it.rate)}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-[#8B0000]">{money(it.closing_stock_amount)}</td>
                                                                <td className="px-4 py-3 text-slate-700">{it.location}</td>
                                                                <td className="px-4 py-3 text-slate-700">{it.required_for}</td>
                                                            </tr>
                                                        );
                                                    };
                                                    return (
                                                        <>
                                                            {stockDailyItems.length > 0 && (
                                                                <>
                                                                    <tr className="bg-amber-100/80 border-y border-amber-300">
                                                                        <td className="px-3 py-2"></td>
                                                                        <td colSpan={14} className="px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-950">
                                                                            Stock Item ({stockDailyItems.length})
                                                                        </td>
                                                                    </tr>
                                                                    {stockDailyItems.map((it, idx) => renderDailyRow(it, idx, stockDailyItems))}
                                                                </>
                                                            )}
                                                            {nonStockDailyItems.length > 0 && (
                                                                <>
                                                                    <tr className="bg-amber-100/80 border-y border-amber-300">
                                                                        <td className="px-3 py-2"></td>
                                                                        <td colSpan={14} className="px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-950">
                                                                            Non Stock Item ({nonStockDailyItems.length})
                                                                        </td>
                                                                    </tr>
                                                                    {nonStockDailyItems.map((it, idx) => renderDailyRow(it, idx, nonStockDailyItems))}
                                                                </>
                                                            )}
                                                        </>
                                                    );
                                                })()
                                            ) : (
                                                <tr>
                                                    <td colSpan={15} className="p-10 text-center text-slate-500">
                                                        {allGroups.length === 0 ? (
                                                            <div className="flex flex-col items-center gap-2">
                                                                <p>No groups or items selected for Daily Monitoring Stock yet.</p>
                                                                {isAdmin && (
                                                                    <Button type="button" size="sm" variant="outline" onClick={openConfigDialog} className="border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100">
                                                                        <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                                                                        Select Groups & Items
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            "No items match your search."
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                        {allDailyItems.length > 0 ? (
                                            <tfoot className="sticky bottom-0 bg-slate-100 font-bold text-slate-900">
                                                <tr className="border-t-2 border-slate-300">
                                                    <td colSpan={12} className="px-3 py-3 text-right">
                                                        Total Closing Stock Amount
                                                        <span className="ml-2 text-xs font-normal text-slate-500">
                                                            (quantities of different U/M are not added together)
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-3 text-right tabular-nums text-[#8B0000]">
                                                        {money(totals.closing_value)}
                                                    </td>
                                                    <td colSpan={2}></td>
                                                </tr>
                                            </tfoot>
                                        ) : null}
                                    </table>
                                </div>
                            </div>
                            {signatories.length > 0 && (
                                <div className="shrink-0 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
                                    <div className="grid gap-6 sm:grid-cols-3">
                                        {signatories.map((sig, sIdx) => {
                                            const isNameOnly = sig.display_mode === "name_only";
                                            const imgSrc = !isNameOnly
                                                ? (sig.signature_data_uri || (sig.signature_url ? `${apiBase()}${sig.signature_url}` : ""))
                                                : "";
                                            return (
                                                <div key={sig.id || sIdx} className="flex flex-col items-center text-center">
                                                    <div className="flex h-12 w-40 items-end justify-center border-b border-slate-400 pb-1">
                                                        {!isNameOnly && imgSrc ? (
                                                            <img src={imgSrc} alt={sig.designation} className="max-h-10 max-w-[140px] object-contain" />
                                                        ) : isNameOnly && sig.employee_name ? (
                                                            <span className="text-xs font-semibold text-slate-800">{sig.employee_name}</span>
                                                        ) : null}
                                                    </div>
                                                    <span className="mt-1.5 text-xs font-bold text-slate-900">{sig.designation}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : isSummaryView ? (
                        <>
                        {/* ── LEVEL 1: ITEM GROUP SUMMARY TABLE ── */}
                        <div className="shrink-0 flex flex-col max-h-[calc(100vh-14rem)] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                            <div className="shrink-0 bg-[#0F172A] text-white px-4 py-3 flex items-center justify-between">
                                <div className="flex items-center gap-2 font-bold text-sm tracking-wide uppercase">
                                    <ClipboardList className="h-4 w-4 text-slate-300" />
                                    Item Categories Summary
                                </div>
                                <span className="text-xs text-slate-300">
                                    Showing {filteredSummaryGroups.length} {filteredSummaryGroups.length === 1 ? "Group" : "Groups"}
                                </span>
                            </div>

                            <div className="flex-1 min-h-0 overflow-auto">
                                <table data-store-native-sno="true" className="w-full min-w-[1020px] text-sm">
                                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                                        <tr>
                                            <th className="min-w-[76px] whitespace-nowrap px-3 py-3 text-center">Sr. No.</th>
                                            <th className="min-w-[260px] whitespace-nowrap px-4 py-3 text-left">Item Group Name</th>
                                            <th className="min-w-[180px] whitespace-nowrap px-4 py-3 text-right">Opening Stock Value</th>
                                            <th className="min-w-[150px] whitespace-nowrap px-4 py-3 text-right">Inward Value</th>
                                            <th className="min-w-[150px] whitespace-nowrap px-4 py-3 text-right">Issue Value</th>
                                            <th className="min-w-[180px] whitespace-nowrap px-4 py-3 text-right">Closing Stock Value</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredSummaryGroups.length > 0 ? (
                                            filteredSummaryGroups.map((g, idx) => (
                                                <tr
                                                    key={g.group_name}
                                                    onClick={() => handleSelectGroup(g.group_name)}
                                                    className="cursor-pointer transition-colors hover:bg-red-50/40"
                                                >
                                                    <td className="px-3 py-3 text-center font-medium text-slate-500">{idx + 1}</td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-2 whitespace-nowrap">
                                                            <span className="font-semibold text-slate-900 hover:text-[#8B0000]">
                                                                {g.group_name}
                                                            </span>
                                                            <span
                                                                className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                                                    g.item_count === 0
                                                                        ? "border-slate-200 bg-slate-100 text-slate-500"
                                                                        : "border-red-200 bg-red-50 text-[#8B0000]"
                                                                }`}
                                                            >
                                                                {g.item_count} {g.item_count === 1 ? "item" : "items"}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                                                        {money(g.opening_value)}
                                                    </td>
                                                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                                                        {money(g.inward_value)}
                                                    </td>
                                                    <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                                                        {money(g.issue_value)}
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                                                        {money(g.closing_value)}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={6} className="p-10 text-center text-slate-500">
                                                    {isDailyMode && allGroups.length === 0 ? (
                                                        <div className="flex flex-col items-center gap-2">
                                                            <p>No groups or items selected for Daily Monitoring Stock yet.</p>
                                                            {isAdmin && (
                                                                <Button type="button" size="sm" variant="outline" onClick={openConfigDialog} className="border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100">
                                                                    <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                                                                    Select Groups & Items
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        "No matching item groups found."
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                    {allGroups.length > 0 ? (
                                        <tfoot className="sticky bottom-0 bg-slate-100 font-bold text-slate-900">
                                            <tr className="border-t-2 border-slate-300">
                                                <td className="px-3 py-3 text-center"></td>
                                                <td className="px-4 py-3">
                                                    Overall Total ({totals.total_groups} {totals.total_groups === 1 ? "Group" : "Groups"})
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums">{money(totals.opening_value)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-emerald-800">{money(totals.inward_value)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-amber-800">{money(totals.issue_value)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-slate-950">{money(totals.closing_value)}</td>
                                            </tr>
                                        </tfoot>
                                    ) : null}
                                </table>
                            </div>
                        </div>
                        <SignatureFooter signatories={signatories} monthKey={monthKey} />
                    </>
                    ) : (
                        /* ── LEVEL 2: GROUP WISE ITEM DETAILS TABLE ── */
                        <div className="shrink-0 flex flex-col gap-3">
                            {activeGroup.uom_summary && activeGroup.uom_summary.length > 0 ? (
                                <div className="shrink-0 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                                    <span className="font-semibold text-slate-600">U/M Wise Quantity Summary (not combined):</span>
                                    {activeGroup.uom_summary.map((u) => (
                                        <span
                                            key={u.uom}
                                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700"
                                        >
                                            <strong className="text-slate-900">{u.uom}:</strong>
                                            <span>Open {qty(u.opening_qty)}</span>
                                            <span className="text-slate-300">|</span>
                                            <span className="text-emerald-700">In {qty(u.inward_qty)}</span>
                                            <span className="text-slate-300">|</span>
                                            <span className="text-amber-700">Iss {qty(u.issue_qty)}</span>
                                            <span className="text-slate-300">|</span>
                                            <span className="font-semibold text-slate-900">Close {qty(u.closing_qty)}</span>
                                        </span>
                                    ))}
                                </div>
                            ) : null}

                            <div className="shrink-0 flex flex-col max-h-[calc(100vh-14rem)] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                                <div className="shrink-0 bg-[#0F172A] text-white px-4 py-3 flex items-center justify-between">
                                    <div className="flex items-center gap-2 font-bold text-sm tracking-wide uppercase">
                                        <Boxes className="h-4 w-4 text-slate-300" />
                                        {activeGroup.group_name} — Item Details
                                    </div>
                                    <span className="text-xs text-slate-300">
                                        {filteredDetailItems.length} {filteredDetailItems.length === 1 ? "Item" : "Items"}
                                    </span>
                                </div>

                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table data-store-native-sno="true" className="w-full min-w-[1780px] text-xs sm:text-sm">
                                        <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                                            <tr>
                                                <th className="min-w-[76px] whitespace-nowrap px-3 py-3 text-center">Sr. No.</th>
                                                <th className="min-w-[230px] whitespace-nowrap px-3.5 py-3 text-left">Item Name</th>
                                                <th className="min-w-[90px] whitespace-nowrap px-3 py-3 text-center">U/M</th>
                                                <th className="min-w-[165px] whitespace-nowrap px-3.5 py-3 text-right">Opening Quantity</th>
                                                <th className="min-w-[155px] whitespace-nowrap px-3.5 py-3 text-right">Inward Quantity</th>
                                                <th className="min-w-[145px] whitespace-nowrap px-3.5 py-3 text-right">Total Quantity</th>
                                                <th className="min-w-[145px] whitespace-nowrap px-3.5 py-3 text-right">Issue Quantity</th>
                                                <th className="min-w-[160px] whitespace-nowrap px-3.5 py-3 text-right">Closing Quantity</th>
                                                <th className="min-w-[110px] whitespace-nowrap px-3.5 py-3 text-right">Rate</th>
                                                <th className="min-w-[195px] whitespace-nowrap px-3.5 py-3 text-right">Closing Stock Amount</th>
                                                <th className="min-w-[140px] whitespace-nowrap px-3.5 py-3 text-left">Location</th>
                                                <th className="min-w-[155px] whitespace-nowrap px-3.5 py-3 text-left">REQUIRED FOR</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {filteredDetailItems.length > 0 ? (
                                                filteredDetailItems.map((it, idx) => (
                                                    <tr key={it.id || `${activeGroup.group_name}-${idx}`} className="hover:bg-slate-50">
                                                        <td className="px-2.5 py-2.5 text-center text-slate-500">{idx + 1}</td>
                                                        <td className="px-3 py-2.5 font-semibold text-slate-900">{it.item_name}</td>
                                                        <td className="px-2.5 py-2.5 text-center">
                                                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                                                                {it.uom}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                                                            {qty(it.opening_quantity)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                                                            {qty(it.inward_quantity)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-800">
                                                            {qty(it.total_quantity)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">
                                                            {qty(it.issue_quantity)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-slate-900">
                                                            {qty(it.closing_quantity)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                                                            {money(it.rate)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#8B0000]">
                                                            {money(it.closing_stock_amount)}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-slate-600">{it.location || "—"}</td>
                                                        <td className="px-3 py-2.5 text-slate-600">{it.required_for || "—"}</td>
                                                    </tr>
                                                ))
                                            ) : (
                                                <tr>
                                                    <td colSpan={15} className="p-10 text-center text-slate-500">
                                                        {activeGroup.item_count === 0
                                                            ? `No items exist in "${activeGroup.group_name}" yet.`
                                                            : "No items match your search."}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                        {activeGroup.item_count > 0 ? (
                                            <tfoot className="sticky bottom-0 bg-slate-100 font-bold text-slate-900">
                                                <tr className="border-t-2 border-slate-300">
                                                    <td colSpan={9} className="px-3 py-3 text-right">
                                                        Total Closing Stock Amount
                                                        <span className="ml-2 text-xs font-normal text-slate-500">
                                                            (quantities of different U/M are not added together)
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-3 text-right tabular-nums text-[#8B0000]">
                                                        {money(activeGroup.closing_value)}
                                                    </td>
                                                    <td colSpan={2}></td>
                                                </tr>
                                            </tfoot>
                                        ) : null}
                                    </table>
                                </div>
                            </div>
                            <SignatureFooter signatories={signatories} monthKey={monthKey} />
                        </div>
                    )}
                </div>
            </div>

            {isDailyMode && (
                <Dialog open={configOpen} onOpenChange={setConfigOpen}>
                    <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col">
                        <DialogHeader>
                            <DialogTitle>Configure Daily Monitoring Stock — Select Groups & Items</DialogTitle>
                            <DialogDescription>
                                Select which items from each group should appear in the Daily Monitoring Stock.
                            </DialogDescription>
                        </DialogHeader>

                        {loadingCatalog ? (
                            <div className="py-12 text-center text-sm text-muted-foreground">Loading groups and items...</div>
                        ) : (
                            <div className="grid gap-4 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
                                {/* Left: Groups List */}
                                <div className="md:col-span-4 border rounded-lg overflow-y-auto max-h-[55vh] bg-slate-50/70 p-2 space-y-1">
                                    {catalogGroups.map((g) => {
                                        const selectedCount = (draftSelected[g.group_name] || []).length;
                                        const totalCount = (g.items || []).length;
                                        const isActive = configActiveGroup === g.group_name;
                                        return (
                                            <button
                                                key={g.group_name}
                                                type="button"
                                                onClick={() => setConfigActiveGroup(g.group_name)}
                                                className={`w-full text-left px-3 py-2 rounded-md text-xs font-semibold flex items-center justify-between transition ${
                                                    isActive
                                                        ? "bg-slate-900 text-white"
                                                        : "text-slate-700 hover:bg-slate-200/70"
                                                }`}
                                            >
                                                <span className="truncate pr-2">{g.group_name}</span>
                                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                    isActive
                                                        ? "bg-white/20 text-white"
                                                        : selectedCount > 0
                                                            ? "bg-emerald-100 text-emerald-800"
                                                            : "bg-slate-200 text-slate-600"
                                                }`}>
                                                    {selectedCount}/{totalCount}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Right: Items in selected group */}
                                <div className="md:col-span-8 border rounded-lg flex flex-col max-h-[55vh] overflow-hidden bg-white">
                                    {(() => {
                                        const currentGroup = catalogGroups.find((g) => g.group_name === configActiveGroup);
                                        if (!currentGroup) {
                                            return <div className="p-8 text-center text-sm text-muted-foreground">Select a group on the left.</div>;
                                        }
                                        const selectedSet = new Set(draftSelected[currentGroup.group_name] || []);
                                        const q = configItemSearch.trim().toLowerCase();
                                        const visibleItems = (currentGroup.items || []).filter((it) =>
                                            !q || (it.item_name || "").toLowerCase().includes(q)
                                        );
                                        return (
                                            <>
                                                <div className="p-3 border-b bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-slate-900">{currentGroup.group_name}</h4>
                                                        <p className="text-[11px] text-slate-500">{selectedSet.size} of {(currentGroup.items || []).length} items selected</p>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
                                                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => selectAllInConfigGroup(currentGroup)}>
                                                            Select All
                                                        </Button>
                                                        <Button type="button" size="sm" variant="ghost" className="h-7 text-xs text-rose-600 hover:text-rose-700" onClick={() => clearConfigGroup(currentGroup.group_name)}>
                                                            Clear
                                                        </Button>
                                                    </div>
                                                </div>
                                                <div className="p-2 border-b">
                                                    <div className="relative">
                                                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                                        <input
                                                            type="text"
                                                            value={configItemSearch}
                                                            onChange={(e) => setConfigItemSearch(e.target.value)}
                                                            placeholder={`Search items in ${currentGroup.group_name}...`}
                                                            className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-cyan-500"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                                                    {visibleItems.length > 0 ? visibleItems.map((it) => {
                                                        const checked = selectedSet.has(it.item_name);
                                                        const itemKey = String(
                                                            it.id || `${currentGroup.group_name.toLowerCase()}::${(it.item_name || "").toLowerCase()}`
                                                        );
                                                        const stockType = draftStockTypes[itemKey] === "non_stock" ? "non_stock" : "stock";
                                                        return (
                                                            <div
                                                                key={it.id || it.item_name}
                                                                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs transition ${
                                                                    checked ? "bg-cyan-50/70 text-slate-900 font-medium" : "hover:bg-slate-50 text-slate-700"
                                                                }`}
                                                            >
                                                                <label className="flex flex-1 min-w-0 items-center gap-2.5 cursor-pointer">
                                                                    <Checkbox
                                                                        checked={checked}
                                                                        onCheckedChange={() => toggleConfigItem(currentGroup.group_name, it.item_name)}
                                                                    />
                                                                    <span className="flex-1 truncate">{it.item_name}</span>
                                                                    <span className="text-[11px] text-slate-400 shrink-0">{it.uom}</span>
                                                                </label>
                                                                {checked && (
                                                                    <div className="inline-flex shrink-0 rounded-md border border-slate-200 bg-white p-0.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setDraftStockTypes((prev) => ({
                                                                                    ...prev,
                                                                                    [itemKey]: "stock",
                                                                                }))
                                                                            }
                                                                            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                                                                                stockType === "stock"
                                                                                    ? "bg-slate-900 text-white"
                                                                                    : "text-slate-600 hover:bg-slate-100"
                                                                            }`}
                                                                        >
                                                                            Stock Item
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setDraftStockTypes((prev) => ({
                                                                                    ...prev,
                                                                                    [itemKey]: "non_stock",
                                                                                }))
                                                                            }
                                                                            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                                                                                stockType === "non_stock"
                                                                                    ? "bg-amber-600 text-white"
                                                                                    : "text-slate-600 hover:bg-slate-100"
                                                                            }`}
                                                                        >
                                                                            Non Stock Item
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    }) : (
                                                        <p className="p-6 text-center text-xs text-muted-foreground">No items match your search.</p>
                                                    )}
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                            </div>
                        )}

                        <DialogFooter className="border-t pt-3 flex items-center justify-between sm:justify-between">
                            <span className="text-xs text-slate-600">
                                Selected: <strong>{Object.keys(draftSelected).length}</strong> groups,{" "}
                                <strong>{Object.values(draftSelected).reduce((sum, arr) => sum + arr.length, 0)}</strong> items
                            </span>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    disabled={saveDailyConfigMut.isPending}
                                    onClick={() =>
                                        saveDailyConfigMut.mutate({
                                            selected_groups: draftSelected,
                                            item_stock_types: draftStockTypes,
                                        })
                                    }
                                >
                                    {saveDailyConfigMut.isPending ? "Saving..." : "Save Selection"}
                                </Button>
                            </div>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            {isDailyMode && (
                <Dialog open={levelsOpen} onOpenChange={setLevelsOpen}>
                    <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col">
                        <DialogHeader>
                            <DialogTitle>Set Min Level, Max Level & Reorder Qty — Daily Monitoring Stock</DialogTitle>
                            <DialogDescription>
                                Fill Min Level, Max Level, and Reorder Qty (next order quantity) for each item.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={levelsSearch}
                                onChange={(e) => setLevelsSearch(e.target.value)}
                                placeholder="Search item name..."
                                className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-cyan-500"
                            />
                        </div>

                        <div className="flex-1 overflow-auto border rounded-lg">
                            <table className="w-full text-xs">
                                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase text-slate-600 border-b">
                                    <tr>
                                        <th className="px-3 py-2.5 text-center w-14">S.No.</th>
                                        <th className="px-3 py-2.5 text-left">Item Name</th>
                                        <th className="px-3 py-2.5 text-center w-20">U/M</th>
                                        <th className="px-3 py-2.5 text-right w-28">Closing Qty</th>
                                        <th className="px-3 py-2.5 text-center w-32">Min Level</th>
                                        <th className="px-3 py-2.5 text-center w-32">Max Level</th>
                                        <th className="px-3 py-2.5 text-right w-28">Reorder Qty</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(() => {
                                        const q = levelsSearch.trim().toLowerCase();
                                        const itemsList = [];
                                        allGroups.forEach((g) => {
                                            (g.items || []).forEach((it) => {
                                                if (!q || (it.item_name || "").toLowerCase().includes(q)) {
                                                    itemsList.push({ ...it, group_name: g.group_name });
                                                }
                                            });
                                        });
                                        if (itemsList.length === 0) {
                                            return (
                                                <tr>
                                                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                                                        {allGroups.length === 0
                                                            ? "No items selected in Daily Monitoring Stock yet. Use 'Select Items' first."
                                                            : "No items match your search."}
                                                    </td>
                                                </tr>
                                            );
                                        }
                                        return itemsList.map((it, idx) => {
                                            const key = String(it.id || `${it.group_name.toLowerCase()}::${(it.item_name || "").toLowerCase()}`);
                                            const entry = draftLevels[key] || {
                                                min_level: it.min_level > 0 ? String(it.min_level) : "",
                                                max_level: it.max_level > 0 ? String(it.max_level) : "",
                                                qty_to_buy: it.qty_to_buy > 0 ? String(it.qty_to_buy) : "",
                                            };
                                            const closing = Number(it.closing_quantity || 0);
                                            return (
                                                <tr key={key} className="hover:bg-slate-50">
                                                    <td className="px-3 py-2 text-center text-slate-500">{idx + 1}</td>
                                                    <td className="px-3 py-2 font-semibold text-slate-900">{it.item_name}</td>
                                                    <td className="px-3 py-2 text-center text-slate-600">{it.uom}</td>
                                                    <td className="px-3 py-2 text-right font-bold text-slate-900">{qty(closing)}</td>
                                                    <td className="px-3 py-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={entry.min_level}
                                                            onChange={(e) =>
                                                                setDraftLevels((prev) => ({
                                                                    ...prev,
                                                                    [key]: { ...entry, min_level: e.target.value },
                                                                }))
                                                            }
                                                            placeholder="0"
                                                            className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-center text-xs outline-none focus:border-cyan-500"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={entry.max_level}
                                                            onChange={(e) =>
                                                                setDraftLevels((prev) => ({
                                                                    ...prev,
                                                                    [key]: { ...entry, max_level: e.target.value },
                                                                }))
                                                            }
                                                            placeholder="0"
                                                            className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-center text-xs outline-none focus:border-cyan-500"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={entry.qty_to_buy}
                                                            onChange={(e) =>
                                                                setDraftLevels((prev) => ({
                                                                    ...prev,
                                                                    [key]: { ...entry, qty_to_buy: e.target.value },
                                                                }))
                                                            }
                                                            placeholder="0"
                                                            className="h-8 w-24 rounded border border-rose-300 bg-rose-50/40 px-2 text-center text-xs font-semibold text-rose-800 outline-none focus:border-rose-500"
                                                        />
                                                    </td>
                                                </tr>
                                            );
                                        });
                                    })()}
                                </tbody>
                            </table>
                        </div>

                        <DialogFooter className="border-t pt-3">
                            <Button type="button" variant="outline" onClick={() => setLevelsOpen(false)}>
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                disabled={saveDailyConfigMut.isPending}
                                onClick={() => {
                                    const payloadLevels = {};
                                    Object.entries(draftLevels).forEach(([k, v]) => {
                                        const mn = Number(v?.min_level || 0);
                                        const mx = Number(v?.max_level || 0);
                                        const qtb = Number(v?.qty_to_buy || 0);
                                        if (mn > 0 || mx > 0 || qtb > 0) {
                                            payloadLevels[k] = { min_level: mn, max_level: mx, qty_to_buy: qtb };
                                        }
                                    });
                                    saveDailyConfigMut.mutate({ item_levels: payloadLevels });
                                }}
                            >
                                {saveDailyConfigMut.isPending ? "Saving..." : "Save Levels"}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
