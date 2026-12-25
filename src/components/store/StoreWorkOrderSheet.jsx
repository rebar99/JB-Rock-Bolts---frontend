import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";
import { resolveFileUrl } from "@/lib/api";
import { amountInWords } from "@/components/store/PurchaseOrderSheet";

export const formatNumber = value =>
    Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatDate = value => {
    if (!value) return "—";
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
};

export const escapeHtml = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
    }[char]));

export const DEFAULT_HYDRA_TERMS = [
    "Scope of Work: All work shall be carried out as per the requirements and instructions of JB Engineering",
    "Duty Hours: The Hydra machine shall remain available at the company premises daily from 9:00 AM to 6:00 PM.",
    "Monthly Hiring Charges: The fixed monthly hiring charges for the Hydra machine shall be ₹45,000/- (Rupees Forty-Five Thousand Only).",
    "Diesel: Diesel required for Hydra operation shall be provided by JB Engineering",
    "Maintenance & Repairs: All maintenance, servicing and repair expenses of the Hydra machine shall be borne by the vendor.",
    "Safety Responsibility: Complete responsibility for machine safety, operator safety and safe operation of the Hydra shall rest with the vendor.",
    "Operator: The vendor shall provide a trained and experienced Hydra operator.",
    "Machine Condition: The vendor shall ensure that the Hydra machine remains in proper working condition throughout the contract period.",
    "The equipment must be readily available for service with operator, as and when required.",
    "Payment Terms: Monthly",
    "Night Shift Hours Adjustment: If the Hydra is required to operate during night hours (beyond regular working hours of 9:00 AM to 6:00 PM), the actual hours worked during the night shift shall be adjusted against the next working day's regular duty hours (9:00 AM to 6:00 PM). The same number of hours worked during the night shall be deducted from the next day's working hours. No additional charges shall be payable for such adjusted hours.",
];

export function printWorkOrder(wo) {
    if (!wo) return;
    const BASE_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
    const resolveUrl = (url) => {
        if (!url) return null;
        if (/^https?:\/\//.test(url)) return url;
        return `${BASE_URL}${url.startsWith("/") ? url : "/" + url}`;
    };
    const sigImg = (url, alt) =>
        url
            ? `<img src="${resolveUrl(url)}" alt="${escapeHtml(alt)}" style="max-height:36px;max-width:110px;object-fit:contain;display:block;mix-blend-mode:multiply"/>`
            : "";

    const sc = wo.signature_config || {};
    const preparedEntry = (sc.prepared_by_list || [])[0];
    const preparedSig = preparedEntry?.signature_url;
    const preparedName = preparedEntry?.user_name || wo.created_by || "";
    const checkedApproved = sc.checked_by?.approved;
    const checkedName = sc.checked_by?.user_name || "";
    const finalApproved = ["Finally Approved", "Approved", "Final Approved", "Completed"].includes(wo.status);
    const approvedName = sc.approved_by?.user_name || "";

    const itemsHtml = (wo.items || []).map((item, idx) => {
        const basic = Number(item.amount) || 0;
        const gstRate = Number(item.gst_rate) || 0;
        const lineTotal = item.total_amount != null && Number(item.total_amount) > 0
            ? Number(item.total_amount)
            : basic + (basic * gstRate) / 100;
        return `
        <tr>
            <td style="text-align:center;width:55px">${idx + 1}</td>
            <td>${escapeHtml(item.description)}</td>
            <td style="text-align:center;width:70px">${item.quantity != null && item.quantity !== "" ? formatNumber(item.quantity) : ""}</td>
            <td style="text-align:right;width:90px">${item.rate != null && item.rate !== "" ? formatNumber(item.rate) : ""}</td>
            <td style="text-align:right;width:105px">${basic ? `&#8377;${formatNumber(basic)}` : ""}</td>
            <td style="text-align:center;width:65px">${gstRate ? `${gstRate}%` : "—"}</td>
            <td style="text-align:right;width:110px">${lineTotal ? `&#8377;${formatNumber(lineTotal)}` : ""}</td>
        </tr>
    `;
    }).join("");

    const termsHtml = (wo.terms_conditions || []).map((term, idx) => `
        <tr><td style="padding:3px 6px;border:1px solid #334155;font-size:10.5px;line-height:1.35">${idx + 1}. ${escapeHtml(term)}</td></tr>
    `).join("");

    const gstRow = Number(wo.gst_amount || 0) > 0
        ? `<tr><td colspan="6" style="font-weight:bold;padding:3px 6px;border:1px solid #334155">GST${Number(wo.gst_rate || 0) > 0 ? ` (${Number(wo.gst_rate)}%)` : ""}:</td><td style="text-align:right;font-weight:bold;padding:3px 6px;border:1px solid #334155">&#8377;${formatNumber(wo.gst_amount)}</td></tr>`
        : "";
    const freightRow = Number(wo.freight_charges || 0) > 0
        ? `<tr><td colspan="6" style="font-weight:bold;padding:3px 6px;border:1px solid #334155">Freight Charges:</td><td style="text-align:right;font-weight:bold;padding:3px 6px;border:1px solid #334155">&#8377;${formatNumber(wo.freight_charges)}</td></tr>`
        : "";

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Work Order ${escapeHtml(wo.order_number)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
  body { margin: 0; padding: 0; font-size: 11px; }
  .sheet { border: 1.5px solid #1e293b; width: 100%; }
  .header-row { display: flex; align-items: stretch; border-bottom: 1.5px solid #1e293b; }
  .logo-box { width: 120px; padding: 6px 8px; display: flex; align-items: center; justify-content: center; border-right: 1px solid #334155; background: #fff; }
  .logo-box img { max-height: 46px; max-width: 100%; object-fit: contain; }
  .title-box { flex: 1; text-align: center; }
  .company-bar { background: #334155; color: #fff; font-weight: bold; font-size: 15px; padding: 5px 10px; letter-spacing: 0.3px; }
  .doc-title { font-weight: bold; font-size: 13px; padding: 4px 10px; letter-spacing: 0.5px; background: #fff; }
  .meta-bar { display: flex; justify-content: space-between; padding: 5px 8px; font-weight: bold; font-size: 11px; border-bottom: 1px solid #334155; }
  .sec-hdr { background: #334155; color: #fff; font-weight: bold; font-size: 11px; padding: 3.5px 8px; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #334155; padding: 3.5px 6px; font-size: 11px; vertical-align: top; }
  th { background: #e2e8f0; font-weight: bold; text-align: center; }
  .sig-grid { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid #334155; }
  .sig-col { border-right: 1px solid #334155; }
  .sig-col:last-child { border-right: none; }
  .sig-hdr { text-align: center; font-weight: bold; border-bottom: 1px solid #334155; padding: 3px; background: #f8fafc; }
  .sig-body { padding: 6px 8px; min-height: 48px; display: flex; align-items: center; gap: 8px; }
  .accept-row { display: flex; justify-content: space-between; padding: 8px 8px; border-top: 1px solid #334155; font-weight: bold; font-size: 11px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header-row">
      <div class="logo-box"><img src="${jbEngineeringLogo}" alt="Logo" /></div>
      <div class="title-box">
        <div class="company-bar">${escapeHtml(wo.company || "RE-Bar Couplers India Private Limited")}</div>
        <div class="doc-title">${escapeHtml(wo.title || "HYDRA WORK ORDER")}</div>
      </div>
    </div>
    <div class="meta-bar">
      <div>Work Order No.: ${escapeHtml(wo.order_number)}</div>
      <div>Date: ${formatDate(wo.wo_date || wo.created_at)}</div>
    </div>

    <div class="sec-hdr">1. VENDOR DETAILS</div>
    <table>
      <tr>
        <td style="width:50%"><b>Vendor Name :</b> ${escapeHtml(wo.vendor_name)}</td>
        <td style="width:50%"><b>Contact No. :</b> ${escapeHtml(wo.vendor_contact || "—")}</td>
      </tr>
      <tr>
        <td><b>Address :</b> ${escapeHtml(wo.vendor_address || "—")}</td>
        <td><b>GST No. :</b> ${escapeHtml(wo.vendor_gst || "N/A")}</td>
      </tr>
      <tr>
        <td colspan="2"><b>Quotation Ref. :</b> ${escapeHtml(wo.quotation_ref || "—")}</td>
      </tr>
    </table>

    <div class="sec-hdr">2. WORK DETAILS</div>
    <table>
      <tr>
        <td style="width:50%"><b>Project :</b> ${escapeHtml(wo.hydra_capacity || "—")}</td>
        <td style="width:50%"><b>Vehicle Registration No. :</b> ${escapeHtml(wo.vehicle_reg_no || "")}</td>
      </tr>
      <tr>
        <td><b>Operator Name :</b> ${escapeHtml(wo.operator_name || "—")}</td>
        <td><b>Work Location:</b> ${escapeHtml(wo.work_location || "—")}</td>
      </tr>
      <tr>
        <td colspan="2"><b>Scope :</b> ${escapeHtml(wo.scope || "—")}</td>
      </tr>
      <tr>
        <td colspan="2" style="line-height:1.5">
          <div><b>Work Start Date:</b> ${formatDate(wo.work_start_date)}</div>
          <div><b>Completion Date:</b> ${formatDate(wo.completion_date)}</div>
          <div><b>Payment Terms:</b> ${escapeHtml(wo.payment_terms || "Monthly")}</div>
        </td>
      </tr>
    </table>

    <div class="sec-hdr">3. WORK &amp; RATE DETAILS</div>
    <table>
      <thead>
        <tr>
          <th style="width:55px">Sr. No.</th>
          <th>Description</th>
          <th style="width:70px">Qty.</th>
          <th style="width:90px">Rate (&#8377;)</th>
          <th style="width:105px">Basic Amount (&#8377;)</th>
          <th style="width:65px">GST</th>
          <th style="width:110px">Total Amount (&#8377;)</th>
        </tr>
      </thead>
      <tbody>
        ${itemsHtml}
        <tr>
          <td colspan="6" style="font-weight:bold">Basic Amount:</td>
          <td style="text-align:right;font-weight:bold">&#8377;${formatNumber(wo.basic_amount)}</td>
        </tr>
        ${gstRow}
        ${freightRow}
        <tr>
          <td colspan="6" style="font-weight:bold">Total Amount:</td>
          <td style="text-align:right;font-weight:bold">&#8377;${formatNumber(wo.total_amount)}</td>
        </tr>
        <tr>
          <td colspan="7" style="font-size:11px;font-style:italic"><b>Amount in Words:</b> ${escapeHtml(amountInWords(wo.total_amount))} Only</td>
        </tr>
      </tbody>
    </table>

    <div class="sec-hdr">4. TERMS &amp; CONDITIONS</div>
    <table>${termsHtml}</table>

    <div class="sig-grid">
      <div class="sig-col">
        <div class="sig-hdr">Prepared By${preparedName ? ` (${escapeHtml(preparedName)})` : ""}</div>
        <div class="sig-body">
          <span><b>Signature:</b></span>
          ${sigImg(preparedSig, "Prepared By")}
        </div>
      </div>
      <div class="sig-col">
        <div class="sig-hdr">Checked By${checkedName ? ` (${escapeHtml(checkedName)})` : ""}</div>
        <div class="sig-body">
          <span><b>Signature:</b></span>
          ${checkedApproved ? sigImg(sc.checked_by?.signature_url, "Checked By") : ""}
        </div>
      </div>
      <div class="sig-col">
        <div class="sig-hdr">Approved By${approvedName ? ` (${escapeHtml(approvedName)})` : ""}</div>
        <div class="sig-body">
          <span><b>Signature:</b></span>
          ${finalApproved && sc.approved_by?.approved ? sigImg(sc.approved_by?.signature_url, "Approved By") : ""}
        </div>
      </div>
    </div>

    <div class="accept-row">
      <div>Vendor / Contractor Acceptance: ______________________________</div>
      <div>Date: ____________________</div>
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=950,height=1050");
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
}

export default function StoreWorkOrderSheet({ order }) {
    if (!order) return null;
    const sc = order.signature_config || {};
    const preparedEntry = (sc.prepared_by_list || [])[0];
    const preparedSig = preparedEntry?.signature_url;
    const preparedName = preparedEntry?.user_name || order.created_by || "";
    const checkedApproved = sc.checked_by?.approved;
    const checkedName = sc.checked_by?.user_name || "";
    const finalApproved = ["Finally Approved", "Approved", "Final Approved", "Completed"].includes(order.status);
    const approvedName = sc.approved_by?.user_name || "";

    return (
        <div className="mx-auto w-full max-w-4xl border-2 border-slate-800 bg-white text-[12px] text-slate-900 shadow-sm">
            {/* Header */}
            <div className="flex items-stretch border-b-2 border-slate-800">
                <div className="flex w-28 shrink-0 items-center justify-center border-r border-slate-700 bg-white p-2">
                    <img src={jbEngineeringLogo} alt="JB Engineering" className="max-h-12 w-auto object-contain" />
                </div>
                <div className="flex-1 text-center">
                    <div className="bg-slate-700 px-3 py-1.5 text-base font-bold tracking-wide text-white">
                        {order.company || "RE-Bar Couplers India Private Limited"}
                    </div>
                    <div className="bg-white px-3 py-1 text-sm font-bold tracking-wider text-slate-900">
                        {order.title || "HYDRA WORK ORDER"}
                    </div>
                </div>
            </div>

            {/* Meta Bar */}
            <div className="flex items-center justify-between border-b border-slate-700 px-3 py-1.5 font-bold">
                <span>Work Order No.: {order.order_number}</span>
                <span>Date: {formatDate(order.wo_date || order.created_at)}</span>
            </div>

            {/* 1. VENDOR DETAILS */}
            <div className="bg-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                1. VENDOR DETAILS
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-700">
                <div className="border-b sm:border-r border-slate-700 px-3 py-1">
                    <span className="font-semibold">Vendor Name :</span> {order.vendor_name}
                </div>
                <div className="border-b border-slate-700 px-3 py-1">
                    <span className="font-semibold">Contact No. :</span> {order.vendor_contact || "—"}
                </div>
                <div className="border-b sm:border-r border-slate-700 px-3 py-1">
                    <span className="font-semibold">Address :</span> {order.vendor_address || "—"}
                </div>
                <div className="border-b border-slate-700 px-3 py-1">
                    <span className="font-semibold">GST No. :</span> {order.vendor_gst || "N/A"}
                </div>
                <div className="sm:col-span-2 px-3 py-1">
                    <span className="font-semibold">Quotation Ref. :</span> {order.quotation_ref || "—"}
                </div>
            </div>

            {/* 2. WORK DETAILS */}
            <div className="bg-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                2. WORK DETAILS
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-700">
                <div className="border-b sm:border-r border-slate-700 px-3 py-1">
                    <span className="font-semibold">Project :</span> {order.hydra_capacity || "—"}
                </div>
                <div className="border-b border-slate-700 px-3 py-1">
                    <span className="font-semibold">Vehicle Registration No. :</span> {order.vehicle_reg_no || ""}
                </div>
                <div className="border-b sm:border-r border-slate-700 px-3 py-1">
                    <span className="font-semibold">Operator Name :</span> {order.operator_name || "—"}
                </div>
                <div className="border-b border-slate-700 px-3 py-1">
                    <span className="font-semibold">Work Location:</span> {order.work_location || "—"}
                </div>
                <div className="sm:col-span-2 border-b border-slate-700 px-3 py-1">
                    <span className="font-semibold">Scope :</span> {order.scope || "—"}
                </div>
                <div className="sm:col-span-2 px-3 py-1.5 space-y-0.5">
                    <div><span className="font-semibold">Work Start Date:</span> {formatDate(order.work_start_date)}</div>
                    <div><span className="font-semibold">Completion Date:</span> {formatDate(order.completion_date)}</div>
                    <div><span className="font-semibold">Payment Terms:</span> {order.payment_terms || "Monthly"}</div>
                </div>
            </div>

            {/* 3. WORK & RATE DETAILS */}
            <div className="bg-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                3. WORK &amp; RATE DETAILS
            </div>
            <table data-store-no-enhance="true" className="w-full border-collapse">
                <thead>
                    <tr className="bg-slate-200 text-center font-bold">
                        <th className="w-16 border-b border-r border-slate-700 px-2 py-1">Sr. No.</th>
                        <th className="border-b border-r border-slate-700 px-2 py-1">Description</th>
                        <th className="w-20 border-b border-r border-slate-700 px-2 py-1">Qty.</th>
                        <th className="w-28 border-b border-r border-slate-700 px-2 py-1">Rate (₹)</th>
                        <th className="w-28 border-b border-r border-slate-700 px-2 py-1">Basic Amount (₹)</th>
                        <th className="w-20 border-b border-r border-slate-700 px-2 py-1">GST</th>
                        <th className="w-32 border-b border-slate-700 px-2 py-1">Total Amount (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    {(order.items || []).map((line, idx) => {
                        const basic = Number(line.amount) || 0;
                        const gstRate = Number(line.gst_rate) || 0;
                        const lineTotal = line.total_amount != null && Number(line.total_amount) > 0
                            ? Number(line.total_amount)
                            : basic + (basic * gstRate) / 100;
                        return (
                        <tr key={idx}>
                            <td className="border-b border-r border-slate-700 px-2 py-1 text-center">{idx + 1}</td>
                            <td className="border-b border-r border-slate-700 px-2 py-1">{line.description}</td>
                            <td className="border-b border-r border-slate-700 px-2 py-1 text-center">
                                {line.quantity != null && line.quantity !== "" ? formatNumber(line.quantity) : ""}
                            </td>
                            <td className="border-b border-r border-slate-700 px-2 py-1 text-right">
                                {line.rate != null && line.rate !== "" ? formatNumber(line.rate) : ""}
                            </td>
                            <td className="border-b border-r border-slate-700 px-2 py-1 text-right font-medium">
                                {basic ? `₹${formatNumber(basic)}` : ""}
                            </td>
                            <td className="border-b border-r border-slate-700 px-2 py-1 text-center">
                                {gstRate ? `${gstRate}%` : "—"}
                            </td>
                            <td className="border-b border-slate-700 px-2 py-1 text-right font-semibold">
                                {lineTotal ? `₹${formatNumber(lineTotal)}` : ""}
                            </td>
                        </tr>
                        );
                    })}
                    <tr className="font-bold">
                        <td colSpan={6} className="border-b border-r border-slate-700 px-2 py-1">Basic Amount:</td>
                        <td className="border-b border-slate-700 px-2 py-1 text-right">₹{formatNumber(order.basic_amount)}</td>
                    </tr>
                    {Number(order.gst_amount || 0) > 0 && (
                        <tr className="font-bold">
                            <td colSpan={6} className="border-b border-r border-slate-700 px-2 py-1">
                                GST{Number(order.gst_rate || 0) > 0 ? ` (${Number(order.gst_rate)}%)` : ""}:
                            </td>
                            <td className="border-b border-slate-700 px-2 py-1 text-right">₹{formatNumber(order.gst_amount)}</td>
                        </tr>
                    )}
                    {Number(order.freight_charges || 0) > 0 && (
                        <tr className="font-bold">
                            <td colSpan={6} className="border-b border-r border-slate-700 px-2 py-1">
                                Freight Charges:
                            </td>
                            <td className="border-b border-slate-700 px-2 py-1 text-right">₹{formatNumber(order.freight_charges)}</td>
                        </tr>
                    )}
                    <tr className="font-bold bg-slate-50">
                        <td colSpan={6} className="border-b border-r border-slate-700 px-2 py-1">Total Amount:</td>
                        <td className="border-b border-slate-700 px-2 py-1 text-right">₹{formatNumber(order.total_amount)}</td>
                    </tr>
                    <tr>
                        <td colSpan={7} className="border-b border-slate-700 px-2 py-1 text-[11px] italic">
                            <span className="font-bold not-italic">Amount in Words:</span> {amountInWords(order.total_amount)} Only
                        </td>
                    </tr>
                </tbody>
            </table>

            {/* 4. TERMS & CONDITIONS */}
            <div className="bg-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                4. TERMS &amp; CONDITIONS
            </div>
            <div className="divide-y divide-slate-700 border-b border-slate-700">
                {(order.terms_conditions || []).map((term, idx) => (
                    <div key={idx} className="px-3 py-1 text-[11.5px] leading-snug">
                        {idx + 1}. {term}
                    </div>
                ))}
            </div>

            {/* Signatures */}
            <div className="grid grid-cols-3 divide-x divide-slate-700 border-b border-slate-700">
                <div>
                    <div className="border-b border-slate-700 bg-slate-50 py-1 text-center font-bold">
                        Prepared By
                        {preparedName && <div className="text-[10.5px] font-semibold text-slate-950">{preparedName}</div>}
                    </div>
                    <div className="flex min-h-[54px] items-center gap-2 px-3 py-2">
                        <span className="font-semibold leading-none">Signature:</span>
                        {preparedSig && (
                            <img src={resolveFileUrl(preparedSig)} alt="Prepared By" className="h-9 w-auto object-contain mix-blend-multiply" />
                        )}
                    </div>
                </div>
                <div>
                    <div className="border-b border-slate-700 bg-slate-50 py-1 text-center font-bold">
                        Checked By
                        {checkedName && <div className="text-[10.5px] font-semibold text-slate-950">{checkedName}</div>}
                    </div>
                    <div className="flex min-h-[54px] items-center gap-2 px-3 py-2">
                        <span className="font-semibold leading-none">Signature:</span>
                        {checkedApproved && sc.checked_by?.signature_url && (
                            <img src={resolveFileUrl(sc.checked_by.signature_url)} alt="Checked By" className="h-9 w-auto object-contain mix-blend-multiply" />
                        )}
                    </div>
                </div>
                <div>
                    <div className="border-b border-slate-700 bg-slate-50 py-1 text-center font-bold">
                        Approved By
                        {approvedName && <div className="text-[10.5px] font-semibold text-slate-950">{approvedName}</div>}
                    </div>
                    <div className="flex min-h-[54px] items-center gap-2 px-3 py-2">
                        <span className="font-semibold leading-none">Signature:</span>
                        {finalApproved && sc.approved_by?.approved && sc.approved_by?.signature_url && (
                            <img src={resolveFileUrl(sc.approved_by.signature_url)} alt="Approved By" className="h-9 w-auto object-contain mix-blend-multiply" />
                        )}
                    </div>
                </div>
            </div>

            {/* Vendor Acceptance */}
            <div className="flex flex-wrap items-center justify-between gap-4 px-3 py-2.5 font-bold">
                <span>Vendor / Contractor Acceptance: ___________________________</span>
                <span>Date: ____________________</span>
            </div>
        </div>
    );
}
