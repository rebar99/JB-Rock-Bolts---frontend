import { Printer, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { jbecLogo } from "@/assets/jbecLogoData";

const COMPANY_NAME = "Re-bar Couplers India Private Ltd.";
const COMPANY_RED = "#c8102e";

const fmtDate = (d) => {
    if (!d) return "—";
    const s = String(d).slice(0, 10);
    const parts = s.split("-");
    if (parts.length !== 3) return s;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

const fmtDateTime = (dt) => {
    if (!dt) return "—";
    const [datePart] = String(dt).split(" ");
    return fmtDate(datePart);
};

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

export function printGatePassDocument(gp, isPdfMode = false) {
    if (!gp) return;
    const isReturnable = gp.gate_pass_type === "Returnable";
    const items = gp.items || [];
    const totalVal = items.reduce((s, i) => s + Number(i.approx_value || 0), 0);

    const rowsHtml = items
        .map(
            (item, idx) => `
            <tr>
                <td style="text-align:center;">${item.s_no || idx + 1}</td>
                <td>${escapeHtml(item.material_description)}</td>
                <td style="text-align:right;font-weight:600;">${Number(item.quantity || 0)}</td>
                <td style="text-align:center;">${escapeHtml(item.unit || "Nos")}</td>
                <td style="text-align:right;">${Number(item.approx_value || 0) > 0 ? "₹" + Number(item.approx_value).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "—"}</td>
                <td>${escapeHtml(item.remarks || "")}</td>
            </tr>`
        )
        .join("");

    const emptyRowsCount = Math.max(0, 5 - items.length);
    const emptyRowsHtml = Array.from({ length: emptyRowsCount })
        .map(
            () => `
            <tr>
                <td style="height:24px;">&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
            </tr>`
        )
        .join("");

    const sigImg = (src) =>
        src && src.startsWith("data:image")
            ? `<img src="${src}" />`
            : `<span class="sig-line">Sign: ........................</span>`;

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${isPdfMode ? "PDF - " : ""}Gate Pass ${escapeHtml(gp.gate_pass_no)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 12px; }
  .sheet { border: 2px solid #0f172a; padding: 14px 16px; }
  .header { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 10px; }
  .doc-logo { height: 54px; width: auto; object-fit: contain; shrink: 0; }
  .header-center { flex: 1; text-align: center; }
  .header-spacer { width: 70px; }
  .company { font-size: 20px; font-weight: 800; letter-spacing: 0.4px; margin: 0; text-transform: uppercase; color: ${COMPANY_RED}; }
  .title { font-size: 13px; font-weight: 700; margin: 6px 0 0; padding: 4px 12px; display: inline-block; border: 1px solid #0f172a; background: #f1f5f9; letter-spacing: 0.5px; color: #0f172a; }
  .meta-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 12px; }
  .grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
  .grid th, .grid td { border: 1px solid #334155; padding: 6px 8px; vertical-align: top; }
  .grid th { background: #e2e8f0; font-weight: 700; font-size: 11px; text-transform: uppercase; }
  .label { font-weight: 700; color: #334155; width: 22%; background: #f8fafc; }
  .val { width: 28%; }
  .sig-table { width: 100%; border-collapse: collapse; margin-top: 16px; table-layout: fixed; }
  .sig-table td { border: 1px solid #334155; width: 33.33%; padding: 8px 10px 6px; text-align: center; vertical-align: top; }
  .sig-box { display: flex; flex-direction: column; justify-content: flex-end; min-height: 98px; }
  .sig-space { height: 48px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 2px; }
  .sig-space img { max-height: 46px; max-width: 155px; object-fit: contain; display: block; }
  .sig-line { font-size: 11px; color: #334155; letter-spacing: 1px; }
  .sig-meta { font-size: 10.5px; color: #334155; line-height: 1.3; margin-bottom: 4px; }
  .sig-meta .sig-name { font-weight: 700; color: #0f172a; min-height: 15px; }
  .sig-title { font-weight: 700; font-size: 10.5px; text-transform: uppercase; border-top: 1px dashed #64748b; padding-top: 5px; min-height: 32px; display: flex; flex-direction: column; justify-content: center; line-height: 1.25; }
  .badge { display: inline-block; padding: 2px 8px; border: 1px solid #0f172a; font-weight: 700; font-size: 11px; text-transform: uppercase; }
  .foot-note { font-size: 10px; color: #475569; margin-top: 8px; display: flex; justify-content: space-between; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <img src="${jbecLogo}" alt="Logo" class="doc-logo" />
      <div class="header-center">
        <h1 class="company">${COMPANY_NAME}</h1>
        <div class="title">MATERIAL ${isReturnable ? "RETURNABLE" : "NON-RETURNABLE"} GATE PASS</div>
      </div>
      <div class="header-spacer"></div>
    </div>

    <div class="meta-row">
      <div><strong>S.No. / Gate Pass No.:</strong> ${escapeHtml(gp.gate_pass_no)}</div>
      <div><strong>Type:</strong> <span class="badge">${escapeHtml(gp.gate_pass_type)}</span></div>
      <div><strong>Date:</strong> ${fmtDate(gp.gate_pass_date)}</div>
    </div>

    <table class="grid">
      <tr>
        <td class="label">Name of Company</td>
        <td class="val" colspan="3"><strong>${escapeHtml(gp.company_name)}</strong>${gp.party_company_name && gp.party_company_name !== gp.company_name ? ` (Party: ${escapeHtml(gp.party_company_name)})` : ""}</td>
      </tr>
      <tr>
        <td class="label">Party GSTIN</td>
        <td class="val">${escapeHtml(gp.party_gstin || "—")}</td>
        <td class="label">Contact No.</td>
        <td class="val">${escapeHtml(gp.contact_number || "—")}</td>
      </tr>
      <tr>
        <td class="label">Reason for Sending</td>
        <td class="val" colspan="3">${escapeHtml(gp.reason_for_sending || "—")}</td>
      </tr>
      <tr>
        <td class="label">Purchase Ref. Bill No. / GR No.</td>
        <td class="val">${escapeHtml(gp.purchase_ref_no || "—")}</td>
        <td class="label">Reference Date</td>
        <td class="val">${fmtDate(gp.reference_date)}</td>
      </tr>
      <tr>
        <td class="label">Vehicle No.</td>
        <td class="val" colspan="3">${escapeHtml(gp.vehicle_no || "—")}</td>
      </tr>
      ${
          isReturnable
              ? `<tr>
        <td class="label">Material Return Within</td>
        <td class="val">${gp.return_within_days != null ? `${gp.return_within_days} Days` : "—"}</td>
        <td class="label">Expected Return Date</td>
        <td class="val"><strong>${fmtDate(gp.expected_return_date)}</strong></td>
      </tr>`
              : ""
      }
      <tr>
        <td class="label">Material Received By</td>
        <td class="val">${escapeHtml(gp.material_received_by || "—")}</td>
        <td class="label">Receiver Signature</td>
        <td class="val" style="vertical-align:bottom;padding-top:16px;">...................................</td>
      </tr>
    </table>

    <table class="grid">
      <thead>
        <tr>
          <th style="width:6%;">S.No.</th>
          <th style="width:42%;text-align:left;">Material Description</th>
          <th style="width:11%;text-align:right;">Qty</th>
          <th style="width:9%;">Unit</th>
          <th style="width:14%;text-align:right;">Approx. Value</th>
          <th style="width:18%;text-align:left;">Remarks</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        ${emptyRowsHtml}
        <tr>
          <td colspan="2" style="text-align:right;font-weight:700;background:#f8fafc;">TOTAL</td>
          <td style="text-align:right;font-weight:700;background:#f8fafc;">${Number(gp.total_qty || 0)}</td>
          <td style="background:#f8fafc;"></td>
          <td style="text-align:right;font-weight:700;background:#f8fafc;">${totalVal > 0 ? "₹" + totalVal.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "—"}</td>
          <td style="background:#f8fafc;"></td>
        </tr>
      </tbody>
    </table>

    <table class="sig-table">
      <tr>
        <td>
          <div class="sig-box">
            <div class="sig-space">${sigImg(gp.prepared_by_signature)}</div>
            <div class="sig-meta">
              <div>Date: ${gp.created_at ? fmtDateTime(gp.created_at) : "____ / ____ / ______"}</div>
            </div>
            <div class="sig-title">Prepare By (Date &amp; Sign)</div>
          </div>
        </td>
        <td>
          <div class="sig-box">
            <div class="sig-space">${sigImg(gp.store_manager_signature)}</div>
            <div class="sig-meta">
              <div>Date: ${gp.store_manager_approved_at ? fmtDateTime(gp.store_manager_approved_at) : "____ / ____ / ______"}</div>
            </div>
            <div class="sig-title">Store Manager (Date &amp; Sign)</div>
          </div>
        </td>
        <td>
          <div class="sig-box">
            <div class="sig-space">${sigImg(gp.authorized_signature)}</div>
            <div class="sig-meta">
              <div>Date: ${gp.authorized_approved_at ? fmtDateTime(gp.authorized_approved_at) : "____ / ____ / ______"}</div>
            </div>
            <div class="sig-title">Authorized Stamp &amp; Seal<br/>Authorized Signatory</div>
          </div>
        </td>
      </tr>
    </table>

    <div class="foot-note">
      <span>Status: <strong>${escapeHtml(gp.status)}</strong></span>
      <span>Printed on IST</span>
    </div>
  </div>
</body>
</html>`;

    // Print via hidden iframe so NO second browser window opens behind the print dialog
    const oldFrame = document.getElementById("gp-print-iframe");
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "gp-print-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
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
            setTimeout(() => {
                iframe.remove();
            }, 1500);
        }
    }, 300);
}

export function GatePassDocumentSheet({ gatePass, onApproveClick, canApproveSM, canApproveAuth }) {
    if (!gatePass) return null;
    const isReturnable = gatePass.gate_pass_type === "Returnable";
    const items = gatePass.items || [];
    const totalVal = items.reduce((s, i) => s + Number(i.approx_value || 0), 0);
    const emptyRowsCount = Math.max(0, 4 - items.length);

    const renderSigSlot = (sig, name, statusLabel, dt, title, actionSlot) => (
        <td className="border border-slate-700 w-1/3 px-3 pt-2 pb-1.5 text-center align-top">
            <div className="flex flex-col justify-end min-h-[102px]">
                <div className="h-[48px] flex items-end justify-center mb-0.5">
                    {sig && sig.startsWith("data:image") ? (
                        <img src={sig} alt="Signature" className="max-h-12 max-w-[155px] object-contain" />
                    ) : (
                        <span className="text-[11px] text-slate-600 tracking-widest">Sign: ..................</span>
                    )}
                </div>
                <div className="text-[11px] text-slate-700 leading-tight mb-1 flex flex-col justify-end">
                    {statusLabel ? (
                        <div className={`text-[10px] font-bold ${statusLabel.includes("Rejected") ? "text-rose-700" : "text-emerald-700"}`}>
                            {statusLabel}
                        </div>
                    ) : null}
                    <div>Date: {dt ? fmtDateTime(dt) : "____ / ____ / ______"}</div>
                </div>
                {actionSlot && <div className="mb-1 flex justify-center">{actionSlot}</div>}
                <div className="border-t border-dashed border-slate-500 pt-1 text-[10.5px] font-bold uppercase text-slate-900 min-h-[32px] flex flex-col justify-center leading-tight">
                    {title}
                </div>
            </div>
        </td>
    );

    return (
        <div className="mx-auto w-full bg-white border-2 border-slate-900 p-4 sm:p-5 text-xs text-slate-900 shadow-sm">
            {/* Header with Logo & Red Company Name */}
            <div className="flex items-center justify-between gap-3 border-b-2 border-slate-900 pb-3 mb-3">
                <img src={jbecLogo} alt="Company Logo" className="h-14 w-auto object-contain shrink-0" />
                <div className="flex-1 text-center">
                    <h2 className="text-lg sm:text-xl font-extrabold uppercase tracking-wide" style={{ color: COMPANY_RED }}>
                        {COMPANY_NAME}
                    </h2>
                    <div className="inline-block mt-1.5 border border-slate-900 bg-slate-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                        MATERIAL {isReturnable ? "RETURNABLE" : "NON-RETURNABLE"} GATE PASS
                    </div>
                </div>
                <div className="hidden sm:block w-16 shrink-0" />
            </div>

            {/* Meta Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                <div><strong>S.No. / Gate Pass No.:</strong> {gatePass.gate_pass_no}</div>
                <div>
                    <strong>Type:</strong>{" "}
                    <span className="inline-block border border-slate-900 px-2 py-0.5 text-[11px] font-bold uppercase">
                        {gatePass.gate_pass_type}
                    </span>
                </div>
                <div><strong>Date:</strong> {fmtDate(gatePass.gate_pass_date)}</div>
            </div>

            {/* Details Grid */}
            <table className="w-full border-collapse mb-3 text-xs">
                <tbody>
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 w-[22%]">Name of Company</td>
                        <td className="border border-slate-700 px-2.5 py-1.5 font-bold" colSpan={3}>
                            {gatePass.company_name}
                            {gatePass.party_company_name && gatePass.party_company_name !== gatePass.company_name
                                ? ` (Party: ${gatePass.party_company_name})`
                                : ""}
                        </td>
                    </tr>
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Party GSTIN</td>
                        <td className="border border-slate-700 px-2.5 py-1.5 w-[28%]">{gatePass.party_gstin || "—"}</td>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 w-[22%]">Contact No.</td>
                        <td className="border border-slate-700 px-2.5 py-1.5 w-[28%]">{gatePass.contact_number || "—"}</td>
                    </tr>
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Reason for Sending</td>
                        <td className="border border-slate-700 px-2.5 py-1.5" colSpan={3}>{gatePass.reason_for_sending || "—"}</td>
                    </tr>
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Purchase Ref. Bill No. / GR No.</td>
                        <td className="border border-slate-700 px-2.5 py-1.5">{gatePass.purchase_ref_no || "—"}</td>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Reference Date</td>
                        <td className="border border-slate-700 px-2.5 py-1.5">{fmtDate(gatePass.reference_date)}</td>
                    </tr>
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Vehicle No.</td>
                        <td className="border border-slate-700 px-2.5 py-1.5" colSpan={3}>{gatePass.vehicle_no || "—"}</td>
                    </tr>
                    {isReturnable && (
                        <tr>
                            <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Material Return Within</td>
                            <td className="border border-slate-700 px-2.5 py-1.5">{gatePass.return_within_days != null ? `${gatePass.return_within_days} Days` : "—"}</td>
                            <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Expected Return Date</td>
                            <td className="border border-slate-700 px-2.5 py-1.5 font-bold">{fmtDate(gatePass.expected_return_date)}</td>
                        </tr>
                    )}
                    <tr>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Material Received By</td>
                        <td className="border border-slate-700 px-2.5 py-1.5">{gatePass.material_received_by || "—"}</td>
                        <td className="border border-slate-700 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700">Receiver Signature</td>
                        <td className="border border-slate-700 px-2.5 py-2.5 align-bottom text-slate-500 tracking-wider">...................................</td>
                    </tr>
                </tbody>
            </table>

            {/* Material Table */}
            <table className="w-full border-collapse mb-4 text-xs">
                <thead>
                    <tr className="bg-slate-200 text-slate-900 uppercase text-[11px]">
                        <th className="border border-slate-700 px-2 py-1.5 w-[7%] text-center">S.No.</th>
                        <th className="border border-slate-700 px-2.5 py-1.5 w-[41%] text-left">Material Description</th>
                        <th className="border border-slate-700 px-2.5 py-1.5 w-[11%] text-right">Qty</th>
                        <th className="border border-slate-700 px-2 py-1.5 w-[9%] text-center">Unit</th>
                        <th className="border border-slate-700 px-2.5 py-1.5 w-[14%] text-right">Approx. Value</th>
                        <th className="border border-slate-700 px-2.5 py-1.5 w-[18%] text-left">Remarks</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((item, idx) => (
                        <tr key={item.id || idx}>
                            <td className="border border-slate-700 px-2 py-1.5 text-center">{item.s_no || idx + 1}</td>
                            <td className="border border-slate-700 px-2.5 py-1.5">{item.material_description}</td>
                            <td className="border border-slate-700 px-2.5 py-1.5 text-right font-bold tabular-nums">{Number(item.quantity || 0)}</td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center">{item.unit || "Nos"}</td>
                            <td className="border border-slate-700 px-2.5 py-1.5 text-right tabular-nums">
                                {Number(item.approx_value || 0) > 0 ? `₹${Number(item.approx_value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                            </td>
                            <td className="border border-slate-700 px-2.5 py-1.5">{item.remarks || ""}</td>
                        </tr>
                    ))}
                    {Array.from({ length: emptyRowsCount }).map((_, i) => (
                        <tr key={`empty-${i}`}>
                            <td className="border border-slate-700 h-7">&nbsp;</td>
                            <td className="border border-slate-700">&nbsp;</td>
                            <td className="border border-slate-700">&nbsp;</td>
                            <td className="border border-slate-700">&nbsp;</td>
                            <td className="border border-slate-700">&nbsp;</td>
                            <td className="border border-slate-700">&nbsp;</td>
                        </tr>
                    ))}
                    <tr className="bg-slate-50 font-bold">
                        <td className="border border-slate-700 px-2.5 py-1.5 text-right" colSpan={2}>TOTAL</td>
                        <td className="border border-slate-700 px-2.5 py-1.5 text-right tabular-nums">{Number(gatePass.total_qty || 0)}</td>
                        <td className="border border-slate-700"></td>
                        <td className="border border-slate-700 px-2.5 py-1.5 text-right tabular-nums">
                            {totalVal > 0 ? `₹${totalVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="border border-slate-700"></td>
                    </tr>
                </tbody>
            </table>

            {/* Signature Blocks */}
            <table className="w-full border-collapse table-fixed">
                <tbody>
                    <tr>
                        {renderSigSlot(
                            gatePass.prepared_by_signature,
                            gatePass.created_by_name,
                            null,
                            gatePass.created_at,
                            <>Prepare By (Date &amp; Sign)</>,
                            null
                        )}
                        {renderSigSlot(
                            gatePass.store_manager_signature,
                            gatePass.store_manager_name || (gatePass.store_manager_status === "Pending" ? "Pending Approval" : ""),
                            gatePass.store_manager_status === "Approved" ? "(Approved)" : gatePass.store_manager_status === "Rejected" ? "(Rejected)" : null,
                            gatePass.store_manager_approved_at,
                            <>Store Manager (Date &amp; Sign)</>,
                            null
                        )}
                        {renderSigSlot(
                            gatePass.authorized_signature,
                            gatePass.authorized_name || (gatePass.authorized_status === "Pending" ? "Pending Approval" : ""),
                            gatePass.authorized_status === "Approved" ? "(Approved)" : gatePass.authorized_status === "Rejected" ? "(Rejected)" : null,
                            gatePass.authorized_approved_at,
                            <>
                                <span>Authorized Stamp &amp; Seal</span>
                                <span>Authorized Signatory</span>
                            </>,
                            null
                        )}
                    </tr>
                </tbody>
            </table>

            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                <span>Status: <strong className="text-slate-800">{gatePass.status}</strong></span>
                <span>Approval: <strong className={gatePass.approval_status === "Approved" ? "text-emerald-700" : gatePass.approval_status === "Rejected" ? "text-rose-700" : "text-amber-700"}>{gatePass.approval_status}</strong></span>
            </div>
        </div>
    );
}

export function GatePassPrintButtons({ gatePass }) {
    return (
        <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => printGatePassDocument(gatePass, false)}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print Gate Pass
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => printGatePassDocument(gatePass, true)}>
                <FileDown className="mr-1.5 h-3.5 w-3.5" /> Download PDF
            </Button>
        </div>
    );
}
