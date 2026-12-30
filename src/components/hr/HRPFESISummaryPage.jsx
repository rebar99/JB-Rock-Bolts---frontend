import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import {
    ShieldCheck,
    HeartPulse,
    Search,
    Download,
    Plus,
    Eye,
    EyeOff,
    Pencil,
    Trash2,
    ArrowLeft,
    Loader2,
    Users,
    CheckCircle2,
    XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    fetchPFDetails,
    fetchPFDetail,
    deletePFDetail,
    exportPFDetailsExcel,
    fetchESIDetails,
    fetchESIDetail,
    deleteESIDetail,
    exportESIDetailsExcel,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PFDetailModal, ESIDetailModal } from "./HRPFESIDetailModals";

function fmtDate(val) {
    if (!val) return "—";
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return val;
        return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    } catch {
        return val;
    }
}

function PFESISummaryBase({ mode }) {
    const isPF = mode === "pf";
    const navigate = useNavigate();
    const location = useLocation();
    const backTarget = location.state?.from || "/hr";
    const backTitle = backTarget === "/hr/attendance" ? "Back to Attendance" : "Back to HR Dashboard";
    const qc = useQueryClient();
    const { user, applicationRole } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("hr") === "admin");

    const [search, setSearch] = useState("");
    const [applicableFilter, setApplicableFilter] = useState("all"); // all | yes | no
    const [modalOpen, setModalOpen] = useState(false);
    const [editId, setEditId] = useState(null);
    const [viewId, setViewId] = useState(null);
    const [revealAadhaar, setRevealAadhaar] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [exporting, setExporting] = useState(false);

    const { data, isLoading } = useQuery({
        queryKey: [isPF ? "hr-pf-details" : "hr-esi-details", search, applicableFilter],
        queryFn: () => {
            const params = {};
            if (search.trim()) params.search = search.trim();
            if (applicableFilter !== "all") params.applicable = applicableFilter;
            return isPF ? fetchPFDetails(params) : fetchESIDetails(params);
        },
    });

    const { data: viewRecord, isLoading: loadingView } = useQuery({
        queryKey: [isPF ? "hr-pf-detail" : "hr-esi-detail", viewId],
        queryFn: () => (isPF ? fetchPFDetail(viewId) : fetchESIDetail(viewId)),
        enabled: Boolean(viewId),
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => (isPF ? deletePFDetail(id) : deleteESIDetail(id)),
        onSuccess: () => {
            toast.success(`${isPF ? "PF" : "ESI"} record deleted successfully.`);
            qc.invalidateQueries({ queryKey: [isPF ? "hr-pf-details" : "hr-esi-details"] });
            qc.invalidateQueries({ queryKey: ["hr-pf-esi-employees"] });
            qc.invalidateQueries({ queryKey: ["hr-dashboard"] });
            qc.invalidateQueries({ queryKey: ["hr-salary-preview"] });
            setDeleteTarget(null);
        },
        onError: (err) => toast.error(err.message || `Failed to delete ${isPF ? "PF" : "ESI"} record.`),
    });

    const handleExport = async () => {
        try {
            setExporting(true);
            const params = {};
            if (search.trim()) params.search = search.trim();
            if (applicableFilter !== "all") params.applicable = applicableFilter;
            if (isPF) await exportPFDetailsExcel(params);
            else await exportESIDetailsExcel(params);
            toast.success(`${isPF ? "PF" : "ESI"} Details exported to Excel.`);
        } catch (err) {
            toast.error(err.message || "Export failed.");
        } finally {
            setExporting(false);
        }
    };

    const items = data?.items || [];
    const total = data?.total ?? items.length;
    const applicableCount = data?.applicable_count ?? 0;
    const notApplicableCount = data?.not_applicable_count ?? 0;

    const AccentIcon = isPF ? ShieldCheck : HeartPulse;
    const accentClasses = isPF
        ? "bg-indigo-100 text-indigo-700 border-indigo-200"
        : "bg-rose-100 text-rose-700 border-rose-200";
    const addBtnClass = isPF
        ? "bg-indigo-600 hover:bg-indigo-700 text-white"
        : "bg-rose-600 hover:bg-rose-700 text-white";

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                    <Button
                        variant="outline"
                        size="icon"
                        onClick={() => navigate(backTarget)}
                        title={backTitle}
                        className="h-9 w-9 shrink-0"
                    >
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div className={`grid h-10 w-10 place-items-center rounded-xl border ${accentClasses}`}>
                        <AccentIcon className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                            {isPF ? "PF Details Summary" : "ESI Details Summary"}
                        </h1>
                        <p className="text-xs text-muted-foreground">
                            {isPF
                                ? "Provident Fund registered employees, UAN records & applicability"
                                : "Employee State Insurance registered employees, IP numbers & applicability"}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => navigate("/hr/attendance")} className="text-xs">
                        Attendance Register
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExport}
                        disabled={exporting || items.length === 0}
                        className="text-xs"
                    >
                        {exporting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                        Export Excel
                    </Button>
                    {isAdmin && (
                        <Button
                            size="sm"
                            onClick={() => { setEditId(null); setModalOpen(true); }}
                            className={`text-xs ${addBtnClass}`}
                        >
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            Add {isPF ? "PF" : "ESI"} Details
                        </Button>
                    )}
                </div>
            </div>

            {/* Count Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl border bg-card p-4 shadow-xs flex items-center justify-between">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Total {isPF ? "PF" : "ESI"} Employees
                        </p>
                        <p className="mt-1 text-2xl font-bold text-foreground">{isLoading ? "—" : total}</p>
                    </div>
                    <div className={`grid h-10 w-10 place-items-center rounded-lg border ${accentClasses}`}>
                        <Users className="h-5 w-5" />
                    </div>
                </div>
                <div className="rounded-xl border bg-card p-4 shadow-xs flex items-center justify-between">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Applicable (Yes)
                        </p>
                        <p className="mt-1 text-2xl font-bold text-emerald-700">{isLoading ? "—" : applicableCount}</p>
                    </div>
                    <div className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="h-5 w-5" />
                    </div>
                </div>
                <div className="rounded-xl border bg-card p-4 shadow-xs flex items-center justify-between">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Not Applicable (No)
                        </p>
                        <p className="mt-1 text-2xl font-bold text-slate-600">{isLoading ? "—" : notApplicableCount}</p>
                    </div>
                    <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                        <XCircle className="h-5 w-5" />
                    </div>
                </div>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-card p-3.5 rounded-xl border shadow-xs">
                <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={isPF ? "Search by UAN, Name, Emp Code or Mobile..." : "Search by IP No, UAN, Name, Emp Code or Mobile..."}
                        className="pl-9 h-9 text-xs"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">Filter:</span>
                    <select
                        value={applicableFilter}
                        onChange={(e) => setApplicableFilter(e.target.value)}
                        className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground focus:ring-1 focus:ring-primary"
                    >
                        <option value="all">All Status</option>
                        <option value="yes">{isPF ? "PF" : "ESI"} Applicable: Yes</option>
                        <option value="no">{isPF ? "PF" : "ESI"} Applicable: No</option>
                    </select>
                </div>
            </div>

            {/* Data Table */}
            <div className="rounded-xl border bg-card shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/60 border-b text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            <tr>
                                <th className="px-4 py-3 text-left w-14">Sno.</th>
                                {!isPF && <th className="px-4 py-3 text-left">IP Number</th>}
                                <th className="px-4 py-3 text-left">UAN Number</th>
                                <th className="px-4 py-3 text-left">Employee Name</th>
                                <th className="px-4 py-3 text-left">Emp Code</th>
                                <th className="px-4 py-3 text-left">DOB</th>
                                <th className="px-4 py-3 text-left">Aadhaar (Masked)</th>
                                <th className="px-4 py-3 text-center">{isPF ? "PF Applicable" : "ESI Applicable"}</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={isPF ? 8 : 9} className="py-12 text-center text-muted-foreground text-xs">
                                        <Loader2 className="h-5 w-5 animate-spin inline mr-2" />
                                        Loading {isPF ? "PF" : "ESI"} details...
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={isPF ? 8 : 9} className="py-12 text-center text-muted-foreground text-xs">
                                        No {isPF ? "PF" : "ESI"} records found.
                                        {isAdmin && ` Click "Add ${isPF ? "PF" : "ESI"} Details" to create one.`}
                                    </td>
                                </tr>
                            ) : (
                                items.map((row, idx) => {
                                    const applicable = isPF ? row.pf_applicable : row.esi_applicable;
                                    return (
                                        <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                                            <td className="px-4 py-3 text-xs text-muted-foreground">{idx + 1}</td>
                                            {!isPF && (
                                                <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                                                    {row.ip_number || "—"}
                                                </td>
                                            )}
                                            <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">
                                                {row.uan_number || "—"}
                                            </td>
                                            <td className="px-4 py-3 font-semibold text-foreground">
                                                {row.employee_name || "—"}
                                            </td>
                                            <td className="px-4 py-3 text-xs font-medium text-muted-foreground">
                                                {row.employee_code || "—"}
                                            </td>
                                            <td className="px-4 py-3 text-xs text-foreground">
                                                {fmtDate(row.date_of_birth)}
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                                                {row.aadhaar_masked || "—"}
                                            </td>
                                            <td className="px-4 py-3 text-center">
                                                <span
                                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                        applicable
                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                            : "bg-slate-100 text-slate-600 border-slate-200"
                                                    }`}
                                                >
                                                    {applicable ? "Yes" : "No"}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="inline-flex items-center gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                        onClick={() => { setRevealAadhaar(false); setViewId(row.id); }}
                                                        title="View Details"
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                    {isAdmin && (
                                                        <>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                                                                onClick={() => { setEditId(row.id); setModalOpen(true); }}
                                                                title="Edit"
                                                            >
                                                                <Pencil className="h-4 w-4" />
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                                                                onClick={() => setDeleteTarget(row)}
                                                                title="Delete"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Add / Edit Modal */}
            {isPF ? (
                <PFDetailModal open={modalOpen} onOpenChange={setModalOpen} editId={editId} />
            ) : (
                <ESIDetailModal open={modalOpen} onOpenChange={setModalOpen} editId={editId} />
            )}

            {/* View Details Modal */}
            <Dialog open={Boolean(viewId)} onOpenChange={(o) => !o && setViewId(null)}>
                <DialogContent className="max-w-xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <span className={`grid h-8 w-8 place-items-center rounded-lg border ${accentClasses}`}>
                                <AccentIcon className="h-4 w-4" />
                            </span>
                            {isPF ? "PF Employee Details" : "ESI Employee Details"}
                        </DialogTitle>
                    </DialogHeader>
                    {loadingView ? (
                        <div className="py-10 text-center text-muted-foreground text-sm">
                            <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading...
                        </div>
                    ) : viewRecord ? (
                        <div className="space-y-3 text-sm">
                            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-4 border">
                                {!isPF && (
                                    <div>
                                        <p className="text-[11px] font-semibold text-muted-foreground uppercase">IP Number</p>
                                        <p className="font-mono font-semibold">{viewRecord.ip_number || "—"}</p>
                                    </div>
                                )}
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">UAN Number</p>
                                    <p className="font-mono font-semibold">{viewRecord.uan_number || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Employee Name</p>
                                    <p className="font-semibold">{viewRecord.employee_name || "—"}</p>
                                    <p className="text-[11px] text-muted-foreground">{viewRecord.employee_code || ""}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Date of Birth</p>
                                    <p>{fmtDate(viewRecord.date_of_birth)}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Aadhaar Card Number</p>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono">
                                            {revealAadhaar && isAdmin ? (viewRecord.aadhaar_number || "—") : (viewRecord.aadhaar_masked || "—")}
                                        </span>
                                        {isAdmin && viewRecord.aadhaar_number && (
                                            <button
                                                type="button"
                                                onClick={() => setRevealAadhaar((r) => !r)}
                                                className="text-muted-foreground hover:text-foreground"
                                                title={revealAadhaar ? "Mask Aadhaar" : "Reveal Aadhaar"}
                                            >
                                                {revealAadhaar ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Gender</p>
                                    <p>{viewRecord.gender || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Father&apos;s / Husband&apos;s Name</p>
                                    <p>{viewRecord.father_or_husband_name || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Mobile Number</p>
                                    <p>{viewRecord.mobile || "—"}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Date of Joining</p>
                                    <p>{fmtDate(viewRecord.date_of_joining)}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">
                                        {isPF ? "PF Applicable" : "ESI Applicable"}
                                    </p>
                                    <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                            (isPF ? viewRecord.pf_applicable : viewRecord.esi_applicable)
                                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                : "bg-slate-100 text-slate-600 border-slate-200"
                                        }`}
                                    >
                                        {(isPF ? viewRecord.pf_applicable : viewRecord.esi_applicable) ? "Yes" : "No"}
                                    </span>
                                </div>
                                {!isPF && (
                                    <div className="col-span-2">
                                        <p className="text-[11px] font-semibold text-muted-foreground uppercase">Family / Nominee Details</p>
                                        <p className="whitespace-pre-wrap text-xs mt-0.5">{viewRecord.family_nominee_details || "—"}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : null}
                    <DialogFooter>
                        {isAdmin && viewRecord && (
                            <Button
                                variant="outline"
                                onClick={() => {
                                    const id = viewRecord.id;
                                    setViewId(null);
                                    setEditId(id);
                                    setModalOpen(true);
                                }}
                            >
                                <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                            </Button>
                        )}
                        <Button onClick={() => setViewId(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Delete {isPF ? "PF" : "ESI"} Record?</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-muted-foreground">
                        Are you sure you want to delete the {isPF ? "PF" : "ESI"} details for{" "}
                        <b className="text-foreground">{deleteTarget?.employee_name}</b> ({deleteTarget?.employee_code})?
                        Historical salary slips will not be affected.
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
                        <Button
                            variant="destructive"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(deleteTarget.id)}
                        >
                            {deleteMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

export function HRPFDetailsPage() {
    return <PFESISummaryBase mode="pf" />;
}

export function HRESIDetailsPage() {
    return <PFESISummaryBase mode="esi" />;
}
