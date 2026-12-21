import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fetchWorkOrder, resolveFileUrl } from "@/lib/api";
import { inr, fmtDateTime } from "@/lib/format";
import { Clock, FileText } from "lucide-react";

const isoToDateInput = (iso) => (iso ? String(iso).slice(0, 10) : "");
const CLOSED_STATUSES = ["Closed", "Short Closed"];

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

export function WorkOrderDetailsDialog({ woId, onClose }) {
    const { data: viewing, isLoading, isError } = useQuery({
        queryKey: ["work-order-detail", woId],
        queryFn: () => fetchWorkOrder(woId),
        enabled: !!woId,
    });

    return (
        <Dialog open={!!woId} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Work Order Details</DialogTitle>
                </DialogHeader>
                {isLoading && (
                    <div className="py-10 text-center text-muted-foreground text-sm">Loading work order details…</div>
                )}
                {isError && !isLoading && (
                    <div className="py-10 text-center text-destructive text-sm">Failed to load work order details.</div>
                )}
                {viewing && !isLoading && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Name of Client</Label>
                            <Input value={viewing.client_name || ""} disabled className="opacity-100 font-medium" />
                        </div>

                        <div className="space-y-2 sm:col-span-2">
                            <Label>Name of Project</Label>
                            <Input value={viewing.project || ""} disabled placeholder="—" className="opacity-100" />
                        </div>

                        <div className="space-y-2">
                            <Label>Work Order No.</Label>
                            <Input value={viewing.wo_number || ""} disabled className="opacity-100 font-medium" />
                        </div>

                        <div className="space-y-2">
                            <Label>Work Order Date</Label>
                            <Input type="date" value={viewing.wo_date ? isoToDateInput(viewing.wo_date) : ""} disabled className="opacity-100" />
                        </div>

                        <div className="space-y-2">
                            <Label>Ship To (Delivery Address)</Label>
                            <Textarea value={viewing.ship_to || ""} disabled rows={2} placeholder="—" className="opacity-100" />
                        </div>

                        <div className="space-y-2">
                            <Label>Bill To (Billing Address)</Label>
                            <Textarea value={viewing.bill_to || ""} disabled rows={2} placeholder="—" className="opacity-100" />
                        </div>

                        <div className="space-y-3 sm:col-span-2">
                            <Label className="text-sm font-semibold">Items</Label>
                            <div className="space-y-2">
                                {(viewing.line_items?.length > 0
                                    ? viewing.line_items
                                    : [{ item: viewing.item, quantity: viewing.total_quantity, completed_quantity: viewing.completed_quantity, uom: viewing.uom || "Nos", unit_price: viewing.unit_price, gst: viewing.gst || "0", freight: viewing.freight || 0 }]
                                ).map((li, idx) => (
                                    <div key={idx} className="rounded-lg border border-border bg-muted/20 p-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                                            <div className="sm:col-span-2 space-y-1.5">
                                                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Item Name</Label>
                                                <Input value={li.item || ""} disabled className="opacity-100" />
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
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-200">
                                            <div className="space-y-1.5">
                                                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Completed</Label>
                                                <Input value={li.completed_quantity ?? "0"} disabled className="opacity-100" />
                                            </div>
                                            <div className="sm:col-span-3 flex items-end justify-end mt-4 pt-4">
                                                <div className="text-right">
                                                    <div className="text-[10px] uppercase text-muted-foreground font-semibold">Subtotal</div>
                                                    <div className="font-bold text-sm text-slate-800">{inr((li.quantity || 0) * (li.unit_price || 0))}</div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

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
                                    <span className="text-sm font-bold text-slate-900">{inr(viewing.freight || 0)}</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 rounded-md border border-primary/20">
                                <span className="text-xs font-bold text-primary uppercase tracking-wider">Grand Total:</span>
                                <span className="text-base font-black text-primary">{inr(viewing.grand_total || 0)}</span>
                            </div>
                        </div>

                        <div className="space-y-2 sm:col-span-2">
                            <Label>Work Description</Label>
                            <Textarea value={viewing.work_description || ""} disabled rows={2} placeholder="—" className="opacity-100" />
                        </div>

                        <div className="space-y-2">
                            <Label>Site Location</Label>
                            <Input value={viewing.site_location || ""} disabled placeholder="—" className="opacity-100" />
                        </div>
                        <div className="space-y-2">
                            <Label>Engineer / Supervisor</Label>
                            <Input value={viewing.engineer_name || ""} disabled placeholder="—" className="opacity-100" />
                        </div>
                        <div className="space-y-2">
                            <Label>Priority</Label>
                            <Input value={viewing.priority || ""} disabled className="opacity-100" />
                        </div>
                        <div className="space-y-2">
                            <Label>Status</Label>
                            <Input value={viewing.status || ""} disabled className="opacity-100" />
                        </div>
                        <div className="space-y-2">
                            <Label>Target Completion Date</Label>
                            <Input type="date" value={viewing.target_completion_date ? isoToDateInput(viewing.target_completion_date) : ""} disabled className="opacity-100" />
                        </div>

                        <div className="space-y-2 sm:col-span-2">
                            <Label className="font-semibold text-amber-700 dark:text-amber-400">Remarks</Label>
                            <Textarea
                                value={viewing.remarks || ""}
                                disabled
                                rows={2}
                                placeholder="No remarks"
                                className="opacity-100 border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700 text-foreground"
                            />
                        </div>

                        {viewing.file_url && (
                            <div className="sm:col-span-2">
                                <Button variant="outline" size="sm" className="w-full" onClick={() => window.open(resolveFileUrl(viewing.file_url), "_blank")}>
                                    <FileText className="h-4 w-4 mr-2" /> View Attached WO Document
                                </Button>
                            </div>
                        )}

                        <div className="sm:col-span-2 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <Clock className="h-4 w-4 text-accent" /> Activity Log
                            </div>
                            <ActivityEntry label="Created By" by={viewing.created_by} at={viewing.created_at} color="primary" />
                            <ActivityEntry label="Last Updated By" by={viewing.last_updated_by} at={viewing.last_updated_at} color="warning" />
                            <ActivityEntry label="Last Opened By" by={viewing.last_opened_by} at={viewing.last_opened_at} color="accent" />
                            {CLOSED_STATUSES.includes(viewing.status) && (
                                <ActivityEntry
                                    label="Closed By"
                                    by={viewing.closed_by}
                                    at={viewing.closed_at}
                                    color="slate-500"
                                    remark={viewing.closed_remark}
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
