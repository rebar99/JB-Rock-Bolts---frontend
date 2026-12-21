import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { fetchPurchaseOrder, fetchPOFulfillmentSummary, resolveFileUrl } from "@/lib/api";
import { inr, fmtDateTime } from "@/lib/format";
import { Clock, FileText, Package } from "lucide-react";

const isoToDateInput = (iso) => (iso ? String(iso).slice(0, 10) : "");
const poDeliveryStatusBadge = (status) =>
    status === "Completed" ? "Delivered" : status === "Short Closed" ? "Short Closed" : status;

const Field = ({ label, value }) => (
    <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-0.5">{label}</div>
        <div className="font-medium text-foreground">{value}</div>
    </div>
);

const ActivityEntry = ({ label, by, at, color, remark }) => (
    <div className={`flex items-start gap-3 text-xs border-l-2 border-${color}/40 pl-3`}>
        <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
            <div className="font-semibold text-foreground">{by || "—"}</div>
            <div className="text-muted-foreground">{at ? fmtDateTime(at) : "—"}</div>
            {remark && <div className="mt-1 text-muted-foreground italic border-l-2 border-muted pl-2">"{remark}"</div>}
        </div>
    </div>
);

export function PurchaseOrderDetailsDialog({ poId, onClose }) {
    const { data: viewing, isLoading, isError } = useQuery({
        queryKey: ["purchase-order-detail", poId],
        queryFn: () => fetchPurchaseOrder(poId),
        enabled: !!poId,
    });

    const { data: poFulfillment, isLoading: poFulfillmentLoading } = useQuery({
        queryKey: ["po-fulfillment-summary", poId],
        queryFn: () => fetchPOFulfillmentSummary(poId),
        enabled: !!poId,
    });

    return (
        <Dialog open={!!poId} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Purchase Order Details</DialogTitle>
                </DialogHeader>
                {isLoading && (
                    <div className="py-10 text-center text-muted-foreground text-sm">Loading purchase order details…</div>
                )}
                {isError && !isLoading && (
                    <div className="py-10 text-center text-destructive text-sm">Failed to load purchase order details.</div>
                )}
                {viewing && !isLoading && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
                        {/* Client */}
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Name of Client</Label>
                            <Input value={viewing.client_name || ""} disabled className="opacity-100 font-medium" />
                        </div>

                        {/* Project */}
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Name of Project</Label>
                            <Input value={viewing.project || ""} disabled placeholder="—" className="opacity-100" />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:col-span-2">
                            {/* PO Number */}
                            <div className="space-y-2">
                                <Label>Purchase Order No.</Label>
                                <Input value={viewing.po_number || ""} disabled className="opacity-100 font-medium" />
                            </div>

                            {/* PO Date */}
                            <div className="space-y-2">
                                <Label>PO Date</Label>
                                <Input type="date" value={viewing.po_date ? isoToDateInput(viewing.po_date) : ""} disabled className="opacity-100" />
                            </div>

                            {/* Validity Date */}
                            <div className="space-y-2">
                                <Label>PO Validity Date</Label>
                                <Input type="date" value={viewing.validity_date ? isoToDateInput(viewing.validity_date) : ""} disabled className="opacity-100" />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Ship To (Delivery Address)</Label>
                            <Textarea value={viewing.ship_to || ""} disabled rows={2} placeholder="—" className="opacity-100" />
                        </div>

                        <div className="space-y-2">
                            <Label>Bill To (Billing Address)</Label>
                            <Textarea value={viewing.bill_to || ""} disabled rows={2} placeholder="—" className="opacity-100" />
                        </div>

                        {/* Items */}
                        <div className="space-y-3 sm:col-span-2">
                            <Label className="text-sm font-semibold">Items</Label>
                            <div className="space-y-2">
                                {(viewing.line_items?.length > 0
                                    ? viewing.line_items
                                    : [{ item: viewing.item, quantity: viewing.total_quantity, uom: viewing.uom || "Nos", unit_price: viewing.unit_price, gst: viewing.gst || "0", freight: viewing.freight || 0 }]
                                ).map((li, idx) => (
                                    <div key={idx} className="rounded-lg border border-border bg-muted/20 p-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                                            <div className="sm:col-span-2 space-y-1.5">
                                                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Item Name</Label>
                                                <div className="min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground break-words leading-snug">
                                                    {li.item || "—"}
                                                </div>
                                            </div>
                                            <div className="sm:col-span-2 space-y-1.5">
                                                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Quantity</Label>
                                                <div className="flex gap-1">
                                                    <Input value={li.quantity ?? ""} disabled className="flex-1 opacity-100" />
                                                    <Input value={li.uom || "Nos"} disabled className="w-20 opacity-100 text-center" />
                                                </div>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Unit Price</Label>
                                                <Input value={li.unit_price ? Number(li.unit_price).toFixed(2) : "0.00"} disabled className="opacity-100" />
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-end mt-4 pt-4 border-t border-slate-200">
                                            <div className="text-right">
                                                <div className="text-[10px] uppercase text-muted-foreground font-semibold">Subtotal</div>
                                                <div className="font-bold text-sm text-slate-800">{inr((li.quantity || 0) * (li.unit_price || 0))}</div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Financial Summary Bar */}
                        <div className="sm:col-span-2 mt-2 p-3 rounded-lg bg-slate-100 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-6">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-slate-600">Subtotal:</span>
                                    <span className="text-sm font-bold text-slate-900">{inr(viewing.subtotal || 0)}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-slate-600">GST:</span>
                                    <span className="text-sm font-bold text-slate-900">
                                        {viewing.gst && viewing.gst !== "0" ? viewing.gst : "Per Item"} ({inr(viewing.gst_amount || 0)})
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-slate-600">Freight:</span>
                                    <span className="text-sm font-bold text-slate-900">
                                        {inr(viewing.freight || 0)}
                                        {Number(viewing.freight || 0) > 0 && (
                                            <span className="ml-1.5 text-xs font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                                {viewing.freight_gst_type || "Without GST"}
                                            </span>
                                        )}
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 rounded-md border border-primary/20">
                                <span className="text-xs font-bold text-primary uppercase tracking-wider">Grand Total:</span>
                                <span className="text-base font-black text-primary">{inr(viewing.grand_total || 0)}</span>
                            </div>
                        </div>

                        {/* Payment Terms */}
                        <div className="space-y-2 sm:col-span-1">
                            <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Payment Terms</Label>
                            <Input value={viewing.payment_terms || ""} disabled placeholder="—" className="h-8 opacity-100" />
                        </div>

                        {/* Remark — highlighted */}
                        <div className="space-y-2 sm:col-span-2">
                            <Label className="font-semibold text-amber-700 dark:text-amber-400">Remark</Label>
                            <Textarea
                                value={viewing.remark || ""}
                                disabled
                                rows={2}
                                placeholder="No remarks"
                                className="opacity-100 border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700 text-foreground"
                            />
                        </div>

                        {/* Document */}
                        {viewing.file_url && (
                            <div className="sm:col-span-2">
                                <Button variant="outline" size="sm" className="w-full" onClick={() => window.open(resolveFileUrl(viewing.file_url), "_blank")}>
                                    <FileText className="h-4 w-4 mr-2" /> View Attached PO Document
                                </Button>
                            </div>
                        )}

                        {/* PO Fulfillment Summary section */}
                        {poFulfillmentLoading && <div className="sm:col-span-2 py-4 text-center text-muted-foreground text-sm">Loading fulfillment summary…</div>}
                        {poFulfillment && !poFulfillmentLoading && (() => {
                            const po = poFulfillment;
                            return (
                                <div className="sm:col-span-2 space-y-5 py-4 border-t border-border mt-4">
                                    <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                                        <Package className="h-4 w-4 text-primary" /> PO Fulfillment Summary
                                    </h3>

                                    {/* Quantity summary */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">PO Quantity</div>
                                            <div className="text-lg font-bold text-foreground">{po.po_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Delivered Quantity</div>
                                            <div className="text-lg font-bold text-success">{po.delivered_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Pending Quantity</div>
                                            <div className="text-lg font-bold text-warning">{po.pending_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                        </div>
                                    </div>

                                    {/* Dispatch history */}
                                    <div className="space-y-2">
                                        <Label className="text-sm font-semibold">Dispatch History</Label>
                                        <div className="rounded-lg border border-border overflow-x-auto">
                                            <table className="w-full text-xs text-left">
                                                <thead className="bg-muted text-muted-foreground font-medium border-b border-border">
                                                    <tr>
                                                        <th className="p-2">Dispatch Date</th>
                                                        <th className="p-2">Invoice No.</th>
                                                        <th className="p-2">Item</th>
                                                        <th className="p-2 text-right">Dispatch Qty</th>
                                                        <th className="p-2 text-right">Amount</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {po.dispatch_history?.map((d, idx) => (
                                                        <tr key={idx} className="border-b border-border/50">
                                                            <td className="p-2 whitespace-nowrap">{d.date}</td>
                                                            <td className="p-2">{d.invoice_number || "—"}</td>
                                                            <td className="p-2 max-w-[200px] truncate" title={d.item || ""}>{d.item || "—"}</td>
                                                            <td className="p-2 text-right whitespace-nowrap">{d.dispatch_qty} <span className="text-muted-foreground">{d.uom}</span></td>
                                                            <td className="p-2 text-right font-medium">{inr(d.amount)}</td>
                                                        </tr>
                                                    ))}
                                                    {(!po.dispatch_history || po.dispatch_history.length === 0) && (
                                                        <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No dispatches yet.</td></tr>
                                                    )}
                                                </tbody>
                                                {po.dispatch_history?.length > 0 && (
                                                    <tfoot>
                                                        <tr className="border-t border-border bg-muted/30 font-semibold">
                                                            <td className="p-2" colSpan={4}>Total <span className="font-normal text-muted-foreground">(Incl. GST)</span></td>
                                                            <td className="p-2 text-right">
                                                                {inr(po.dispatch_history.reduce((sum, d) => sum + (d.amount || 0), 0))}
                                                            </td>
                                                        </tr>
                                                    </tfoot>
                                                )}
                                            </table>
                                        </div>
                                    </div>

                                    {/* Dispatch / payment / status summary */}
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm border-b border-border pb-4">
                                        <Field label="Total Dispatches" value={po.total_dispatches} />
                                        <Field label="Last Dispatch Date" value={po.last_dispatch_date || "—"} />
                                        <div>
                                            <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">Delivery Status</div>
                                            <StatusBadge status={poDeliveryStatusBadge(po.delivery_status)} label={po.delivery_status} />
                                        </div>
                                        <Field label="Payment Received" value={inr(po.payment_received)} />
                                        <Field label="Pending Payment" value={inr(po.pending_payment)} />
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Activity Log */}
                        <div className="sm:col-span-2 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <Clock className="h-4 w-4 text-accent" /> Activity Log
                            </div>
                            <ActivityEntry label="Created By" by={viewing.created_by} at={viewing.created_at} color="primary" />
                            <ActivityEntry label="Last Updated By" by={viewing.last_updated_by} at={viewing.last_updated_at} color="warning" />
                            <ActivityEntry label="Last Opened By" by={viewing.last_opened_by} at={viewing.last_opened_at} color="accent" />
                            {viewing.short_closed && (
                                <ActivityEntry
                                    label="Short Closed By"
                                    by={viewing.short_closed_by}
                                    at={viewing.short_closed_at}
                                    color="slate-500"
                                    remark={viewing.short_closed_remark}
                                />
                            )}
                        </div>
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Close</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
