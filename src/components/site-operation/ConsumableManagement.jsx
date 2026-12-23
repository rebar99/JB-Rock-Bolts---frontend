import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertTriangle,
    ArrowDownToLine,
    ArrowUpFromLine,
    ClipboardCheck,
    ExternalLink,
    Package,
    Pencil,
    Plus,
    Trash2,
    Upload,
} from "lucide-react";
import { toast } from "sonner";
import { siteApi } from "@/lib/siteOperationApi";
import { resolveFileUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/format";

const UNITS = ["Nos", "Kg", "Litre", "Meter", "Box", "Packet", "Set", "Roll", "Pair"];
const MONTHS = [
    { value: 1, label: "January" }, { value: 2, label: "February" }, { value: 3, label: "March" },
    { value: 4, label: "April" }, { value: 5, label: "May" }, { value: 6, label: "June" },
    { value: 7, label: "July" }, { value: 8, label: "August" }, { value: 9, label: "September" },
    { value: 10, label: "October" }, { value: 11, label: "November" }, { value: 12, label: "December" },
];

export default function ConsumableManagement() {
    const qc = useQueryClient();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    const [tab, setTab] = useState("stock-report");
    const [filterProject, setFilterProject] = useState("");
    const [filterStation, setFilterStation] = useState("");
    const [filterMaterial, setFilterMaterial] = useState("");
    const [filterMonth, setFilterMonth] = useState(now.getMonth() + 1);
    const [filterYear, setFilterYear] = useState(now.getFullYear());

    const years = useMemo(() => {
        const y = now.getFullYear();
        return [y - 2, y - 1, y, y + 1];
    }, []);

    const { data: perms } = useQuery({ queryKey: ["so-perms"], queryFn: siteApi.getPermissions });
    const isAdmin = Boolean(perms?.is_admin);
    const canDelete = Boolean(perms?.can_delete);

    const { data: clients = [] } = useQuery({ queryKey: ["so-clients"], queryFn: siteApi.getClients });
    const { data: projects = [] } = useQuery({ queryKey: ["so-projects"], queryFn: () => siteApi.getProjects() });
    const { data: filterStations = [] } = useQuery({
        queryKey: ["so-stations", filterProject],
        queryFn: () => siteApi.getStations({ project_id: filterProject || undefined }),
    });
    const { data: materials = [] } = useQuery({ queryKey: ["so-materials"], queryFn: () => siteApi.getMaterials() });
    const activeMaterials = useMemo(() => materials.filter((m) => m.status === "Active"), [materials]);
    const { data: equipmentList = [] } = useQuery({
        queryKey: ["so-equipment"],
        queryFn: () => siteApi.getEquipment({ active_only: true }),
    });

    const invalidateAllStock = () => {
        qc.invalidateQueries({ queryKey: ["so-stock-report"] });
        qc.invalidateQueries({ queryKey: ["so-inwards"] });
        qc.invalidateQueries({ queryKey: ["so-issues"] });
        qc.invalidateQueries({ queryKey: ["so-consumptions"] });
        qc.invalidateQueries({ queryKey: ["so-avail-stock"] });
        qc.invalidateQueries({ queryKey: ["so-dashboard"] });
    };

    // ── Queries ──
    const { data: stockReport } = useQuery({
        queryKey: ["so-stock-report", filterProject, filterStation, filterMaterial, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getStockReport({
                project_id: filterProject || undefined,
                station_id: filterStation || undefined,
                material_id: filterMaterial || undefined,
                month: filterMonth,
                year: filterYear,
            }),
    });

    const { data: inwards = [] } = useQuery({
        queryKey: ["so-inwards", filterProject, filterStation, filterMaterial, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getInwards({
                project_id: filterProject || undefined,
                station_id: filterStation || undefined,
                material_id: filterMaterial || undefined,
                month: filterMonth,
                year: filterYear,
            }),
    });

    const { data: issues = [] } = useQuery({
        queryKey: ["so-issues", filterProject, filterStation, filterMaterial, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getIssues({
                project_id: filterProject || undefined,
                station_id: filterStation || undefined,
                material_id: filterMaterial || undefined,
                month: filterMonth,
                year: filterYear,
            }),
    });

    const { data: consumptions = [] } = useQuery({
        queryKey: ["so-consumptions", filterProject, filterStation, filterMaterial, filterMonth, filterYear],
        queryFn: () =>
            siteApi.getConsumptions({
                project_id: filterProject || undefined,
                station_id: filterStation || undefined,
                material_id: filterMaterial || undefined,
                month: filterMonth,
                year: filterYear,
            }),
    });

    // ── Material Master Modal ──
    const [matModal, setMatModal] = useState(false);
    const [editingMat, setEditingMat] = useState(null);
    const [matForm, setMatForm] = useState({
        material_name: "",
        material_code: "",
        category: "General",
        unit: "Nos",
        min_stock_level: "0",
        description: "",
        status: "Active",
    });

    const saveMatMut = useMutation({
        mutationFn: (payload) =>
            editingMat ? siteApi.updateMaterial(editingMat.id, payload) : siteApi.createMaterial(payload),
        onSuccess: () => {
            toast.success(editingMat ? "Material updated." : "Material created.");
            setMatModal(false);
            qc.invalidateQueries({ queryKey: ["so-materials"] });
            invalidateAllStock();
        },
        onError: (e) => toast.error(e.message),
    });

    // ── Inward Modal ──
    const [inwModal, setInwModal] = useState(false);
    const [uploadingBill, setUploadingBill] = useState(false);
    const [inwForm, setInwForm] = useState({
        client_name: "",
        project_name: "",
        station_name: "",
        inward_date: todayStr,
        material_name: "",
        quantity_received: "",
        unit: "Nos",
        supplier_name: "",
        invoice_challan_no: "",
        bill_file_url: "",
        remarks: "",
    });

    const saveInwMut = useMutation({
        mutationFn: (payload) => siteApi.createInward(payload),
        onSuccess: () => {
            toast.success("Material inward saved. Stock updated.");
            setInwModal(false);
            qc.invalidateQueries({ queryKey: ["so-clients"] });
            qc.invalidateQueries({ queryKey: ["so-projects"] });
            qc.invalidateQueries({ queryKey: ["so-stations"] });
            qc.invalidateQueries({ queryKey: ["so-materials"] });
            invalidateAllStock();
        },
        onError: (e) => toast.error(e.message),
    });

    // ── Issue Modal ──
    const [issModal, setIssModal] = useState(false);
    const [issForm, setIssForm] = useState({
        issue_date: todayStr,
        project_name: "",
        station_name: "",
        material_name: "",
        issue_quantity: "",
        unit: "Nos",
        issued_to: "",
        purpose: "",
        shift: "Day",
        remarks: "",
    });
    const matchedIssMat = activeMaterials.find((m) => m.material_name.toLowerCase() === issForm.material_name.trim().toLowerCase());
    const matchedIssProj = projects.find((p) => p.name.toLowerCase() === issForm.project_name.trim().toLowerCase());
    const matchedIssSt = filterStations.find((s) => s.name.toLowerCase() === issForm.station_name.trim().toLowerCase());
    const { data: liveAvail } = useQuery({
        queryKey: ["so-avail-stock", matchedIssMat?.id, matchedIssProj?.id, matchedIssSt?.id],
        queryFn: () =>
            siteApi.getAvailableStock({
                material_id: matchedIssMat.id,
                project_id: matchedIssProj?.id || undefined,
                station_id: matchedIssSt?.id || undefined,
            }),
        enabled: issModal && Boolean(matchedIssMat?.id),
    });

    const saveIssMut = useMutation({
        mutationFn: (payload) => siteApi.createIssue(payload),
        onSuccess: () => {
            toast.success("Material issued. Available stock updated.");
            setIssModal(false);
            qc.invalidateQueries({ queryKey: ["so-projects"] });
            qc.invalidateQueries({ queryKey: ["so-stations"] });
            qc.invalidateQueries({ queryKey: ["so-materials"] });
            invalidateAllStock();
        },
        onError: (e) => toast.error(e.message),
    });

    // ── Consumption Modal ──
    const [conModal, setConModal] = useState(false);
    const [conForm, setConForm] = useState({
        consumption_date: todayStr,
        client_name: "",
        project_name: "",
        station_name: "",
        equipment_name: "",
        shift: "Day",
        material_name: "",
        issued_quantity: "",
        actual_consumed_quantity: "",
        returned_quantity: "0",
        wastage_quantity: "0",
        remarks: "",
    });

    const saveConMut = useMutation({
        mutationFn: (payload) => siteApi.createConsumption(payload),
        onSuccess: () => {
            toast.success("Consumption saved & stock reconciled.");
            setConModal(false);
            invalidateAllStock();
        },
        onError: (e) => toast.error(e.message),
    });

    // ── Delete Confirm ──
    const [deleteInfo, setDeleteInfo] = useState(null); // { type, id, label }
    const deleteMut = useMutation({
        mutationFn: async ({ type, id }) => {
            if (type === "material") return siteApi.deleteMaterial(id);
            if (type === "inward") return siteApi.deleteInward(id);
            if (type === "issue") return siteApi.deleteIssue(id);
            if (type === "consumption") return siteApi.deleteConsumption(id);
        },
        onSuccess: () => {
            toast.success("Record deleted and audited.");
            setDeleteInfo(null);
            qc.invalidateQueries({ queryKey: ["so-materials"] });
            invalidateAllStock();
        },
        onError: (e) => toast.error(e.message),
    });

    const handleBillUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingBill(true);
        try {
            const res = await siteApi.uploadBill(file);
            setInwForm((prev) => ({ ...prev, bill_file_url: res.file_url }));
            toast.success("Bill/Challan uploaded.");
        } catch (err) {
            toast.error(err.message);
        } finally {
            setUploadingBill(false);
        }
    };

    const stockRows = stockReport?.rows || [];

    return (
        <div className="space-y-5">
            {/* Shared Filters */}
            <Card>
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-bold">Consumable & Stock Management</h2>
                            <p className="text-xs text-muted-foreground">
                                Transaction-based Material Inward, Store Issue, Actual Consumption & Stock Reconciliation
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                size="sm"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => {
                                    setInwForm({
                                        client_name: "",
                                        project_name: projects.find((p) => String(p.id) === String(filterProject))?.name || "",
                                        station_name: filterStations.find((s) => String(s.id) === String(filterStation))?.name || "",
                                        inward_date: todayStr, material_name: "", quantity_received: "", unit: "Nos",
                                        supplier_name: "", invoice_challan_no: "", bill_file_url: "", remarks: "",
                                    });
                                    setInwModal(true);
                                }}
                            >
                                <ArrowDownToLine className="h-4 w-4 mr-1.5" /> Material Inward
                            </Button>
                            <Button
                                size="sm"
                                className="bg-blue-600 hover:bg-blue-700 text-white"
                                onClick={() => {
                                    setIssForm({
                                        issue_date: todayStr,
                                        project_name: projects.find((p) => String(p.id) === String(filterProject))?.name || "",
                                        station_name: filterStations.find((s) => String(s.id) === String(filterStation))?.name || "",
                                        material_name: "", issue_quantity: "", unit: "Nos", issued_to: "",
                                        purpose: "", shift: "Day", remarks: "",
                                    });
                                    setIssModal(true);
                                }}
                            >
                                <ArrowUpFromLine className="h-4 w-4 mr-1.5" /> Material Issue
                            </Button>
                            <Button
                                size="sm"
                                className="bg-amber-600 hover:bg-amber-700 text-white"
                                onClick={() => {
                                    setConForm({
                                        consumption_date: todayStr, client_name: "",
                                        project_name: projects.find((p) => String(p.id) === String(filterProject))?.name || "",
                                        station_name: filterStations.find((s) => String(s.id) === String(filterStation))?.name || "",
                                        equipment_name: "", shift: "Day",
                                        material_name: "", issued_quantity: "", actual_consumed_quantity: "",
                                        returned_quantity: "0", wastage_quantity: "0", remarks: "",
                                    });
                                    setConModal(true);
                                }}
                            >
                                <ClipboardCheck className="h-4 w-4 mr-1.5" /> Record Consumption
                            </Button>
                            {isAdmin && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setEditingMat(null);
                                        setMatForm({
                                            material_name: "", material_code: "", category: "General",
                                            unit: "Nos", min_stock_level: "0", description: "", status: "Active",
                                        });
                                        setMatModal(true);
                                    }}
                                >
                                    <Plus className="h-4 w-4 mr-1.5" /> Add Material
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t">
                        <select
                            value={filterProject}
                            onChange={(e) => { setFilterProject(e.target.value); setFilterStation(""); }}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Projects</option>
                            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <select
                            value={filterStation}
                            onChange={(e) => setFilterStation(e.target.value)}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Stations</option>
                            {filterStations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <select
                            value={filterMaterial}
                            onChange={(e) => setFilterMaterial(e.target.value)}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            <option value="">All Materials</option>
                            {materials.map((m) => <option key={m.id} value={m.id}>{m.material_name}</option>)}
                        </select>
                        <select
                            value={filterMonth}
                            onChange={(e) => setFilterMonth(Number(e.target.value))}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                        <select
                            value={filterYear}
                            onChange={(e) => setFilterYear(Number(e.target.value))}
                            className="h-9 rounded-md border bg-background px-2.5 text-sm"
                        >
                            {years.map((y) => <option key={y} value={y}>{y}</option>)}
                        </select>
                    </div>
                </CardContent>
            </Card>

            <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="flex-wrap h-auto">
                    <TabsTrigger value="stock-report">Material Stock Report</TabsTrigger>
                    <TabsTrigger value="inwards">Material Inward ({inwards.length})</TabsTrigger>
                    <TabsTrigger value="issues">Material Issue ({issues.length})</TabsTrigger>
                    <TabsTrigger value="consumptions">Material Consumption ({consumptions.length})</TabsTrigger>
                    <TabsTrigger value="master">Material Master ({materials.length})</TabsTrigger>
                </TabsList>

                {/* 1. Stock Report */}
                <TabsContent value="stock-report" className="mt-4">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-base">
                                Stock Report — {stockReport?.month_label || ""}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">S.No</th>
                                        <th className="p-3 text-left">Material Name</th>
                                        <th className="p-3 text-right">Opening Stock</th>
                                        <th className="p-3 text-right">Received Qty</th>
                                        <th className="p-3 text-right">Issued Qty</th>
                                        <th className="p-3 text-right">Consumed Qty</th>
                                        <th className="p-3 text-right">Returned Qty</th>
                                        <th className="p-3 text-right">Wastage</th>
                                        <th className="p-3 text-right">Available Stock</th>
                                        <th className="p-3 text-center">Alert</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stockRows.length === 0 ? (
                                        <tr><td colSpan={10} className="p-6 text-center text-muted-foreground">No materials found.</td></tr>
                                    ) : (
                                        stockRows.map((r) => (
                                            <tr key={r.material_id} className={`border-b ${r.is_low_stock ? "bg-red-50/50" : "hover:bg-muted/30"}`}>
                                                <td className="p-3">{r.s_no}</td>
                                                <td className="p-3">
                                                    <div className="font-medium">{r.material_name}</div>
                                                    <div className="text-xs text-muted-foreground">{r.material_code} • {r.unit}</div>
                                                </td>
                                                <td className="p-3 text-right">{r.opening_stock}</td>
                                                <td className="p-3 text-right text-emerald-700 font-medium">+{r.received_qty}</td>
                                                <td className="p-3 text-right text-blue-700 font-medium">-{r.issued_qty}</td>
                                                <td className="p-3 text-right">{r.consumed_qty}</td>
                                                <td className="p-3 text-right text-teal-700">+{r.returned_qty}</td>
                                                <td className="p-3 text-right text-amber-700">{r.wastage_qty}</td>
                                                <td className="p-3 text-right font-bold">{r.available_stock} {r.unit}</td>
                                                <td className="p-3 text-center">
                                                    {r.is_low_stock ? (
                                                        <Badge variant="destructive" className="gap-1">
                                                            <AlertTriangle className="h-3 w-3" /> Low (&lt;{r.min_stock_level})
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-emerald-700 border-emerald-300">OK</Badge>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 2. Material Inward */}
                <TabsContent value="inwards" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Date</th>
                                        <th className="p-3 text-left">Client / Project / Station</th>
                                        <th className="p-3 text-left">Material</th>
                                        <th className="p-3 text-right">Qty Received</th>
                                        <th className="p-3 text-left">Supplier / Challan</th>
                                        <th className="p-3 text-center">Bill</th>
                                        <th className="p-3 text-left">Audit</th>
                                        <th className="p-3 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {inwards.length === 0 ? (
                                        <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No inward entries found.</td></tr>
                                    ) : (
                                        inwards.map((r) => (
                                            <tr key={r.id} className="border-b hover:bg-muted/30">
                                                <td className="p-3 whitespace-nowrap">{r.inward_date}</td>
                                                <td className="p-3">
                                                    <div className="font-medium">{r.project_name} ({r.station_name})</div>
                                                    <div className="text-xs text-muted-foreground">{r.client_name}</div>
                                                </td>
                                                <td className="p-3 font-medium">{r.material_name}</td>
                                                <td className="p-3 text-right font-bold text-emerald-700">+{r.quantity_received} {r.unit}</td>
                                                <td className="p-3 text-xs">
                                                    <div>{r.supplier_name || "-"}</div>
                                                    <div className="text-muted-foreground">{r.invoice_challan_no || "-"}</div>
                                                </td>
                                                <td className="p-3 text-center">
                                                    {r.bill_file_url ? (
                                                        <a href={resolveFileUrl(r.bill_file_url)} target="_blank" rel="noreferrer" className="inline-flex items-center text-xs text-blue-600 hover:underline">
                                                            View <ExternalLink className="h-3 w-3 ml-1" />
                                                        </a>
                                                    ) : "-"}
                                                </td>
                                                <td className="p-3 text-xs text-muted-foreground">
                                                    <div>{r.created_by}</div>
                                                    <div>{fmtDateTime(r.created_at)}</div>
                                                </td>
                                                <td className="p-3 text-center">
                                                    {canDelete && (
                                                        <Button size="icon" variant="ghost" onClick={() => setDeleteInfo({ type: "inward", id: r.id, label: `Inward #${r.id}` })}>
                                                            <Trash2 className="h-4 w-4 text-red-500" />
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 3. Material Issue */}
                <TabsContent value="issues" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Date</th>
                                        <th className="p-3 text-left">Project / Station</th>
                                        <th className="p-3 text-left">Material</th>
                                        <th className="p-3 text-right">Issued Qty</th>
                                        <th className="p-3 text-left">Issued To</th>
                                        <th className="p-3 text-left">Shift / Purpose</th>
                                        <th className="p-3 text-left">Audit</th>
                                        <th className="p-3 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {issues.length === 0 ? (
                                        <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No issue entries found.</td></tr>
                                    ) : (
                                        issues.map((r) => (
                                            <tr key={r.id} className="border-b hover:bg-muted/30">
                                                <td className="p-3 whitespace-nowrap">{r.issue_date}</td>
                                                <td className="p-3">
                                                    <div className="font-medium">{r.project_name}</div>
                                                    <div className="text-xs text-muted-foreground">{r.station_name}</div>
                                                </td>
                                                <td className="p-3 font-medium">{r.material_name}</td>
                                                <td className="p-3 text-right font-bold text-blue-700">{r.issue_quantity} {r.unit}</td>
                                                <td className="p-3">{r.issued_to}</td>
                                                <td className="p-3 text-xs">
                                                    <Badge variant="outline">{r.shift}</Badge>
                                                    <div className="text-muted-foreground mt-0.5">{r.purpose || "-"}</div>
                                                </td>
                                                <td className="p-3 text-xs text-muted-foreground">
                                                    <div>{r.created_by}</div>
                                                    <div>{fmtDateTime(r.created_at)}</div>
                                                </td>
                                                <td className="p-3 text-center">
                                                    {canDelete && (
                                                        <Button size="icon" variant="ghost" onClick={() => setDeleteInfo({ type: "issue", id: r.id, label: `Issue #${r.id}` })}>
                                                            <Trash2 className="h-4 w-4 text-red-500" />
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 4. Material Consumption */}
                <TabsContent value="consumptions" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Date</th>
                                        <th className="p-3 text-left">Project / Station</th>
                                        <th className="p-3 text-left">Equipment / Shift</th>
                                        <th className="p-3 text-left">Material</th>
                                        <th className="p-3 text-right">Issued</th>
                                        <th className="p-3 text-right">Consumed</th>
                                        <th className="p-3 text-right">Returned</th>
                                        <th className="p-3 text-right">Wastage</th>
                                        <th className="p-3 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {consumptions.length === 0 ? (
                                        <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">No consumption entries found.</td></tr>
                                    ) : (
                                        consumptions.map((r) => (
                                            <tr key={r.id} className="border-b hover:bg-muted/30">
                                                <td className="p-3 whitespace-nowrap">{r.consumption_date}</td>
                                                <td className="p-3">
                                                    <div className="font-medium">{r.project_name}</div>
                                                    <div className="text-xs text-muted-foreground">{r.station_name}</div>
                                                </td>
                                                <td className="p-3 text-xs">
                                                    <div>{r.equipment_name}</div>
                                                    <Badge variant="outline">{r.shift}</Badge>
                                                </td>
                                                <td className="p-3 font-medium">{r.material_name}</td>
                                                <td className="p-3 text-right">{r.issued_quantity}</td>
                                                <td className="p-3 text-right font-semibold">{r.actual_consumed_quantity}</td>
                                                <td className="p-3 text-right text-teal-700">{r.returned_quantity}</td>
                                                <td className="p-3 text-right text-amber-700">{r.wastage_quantity}</td>
                                                <td className="p-3 text-center">
                                                    {canDelete && (
                                                        <Button size="icon" variant="ghost" onClick={() => setDeleteInfo({ type: "consumption", id: r.id, label: `Consumption #${r.id}` })}>
                                                            <Trash2 className="h-4 w-4 text-red-500" />
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 5. Material Master */}
                <TabsContent value="master" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Code</th>
                                        <th className="p-3 text-left">Material Name</th>
                                        <th className="p-3 text-left">Category</th>
                                        <th className="p-3 text-left">Unit</th>
                                        <th className="p-3 text-right">Min Stock</th>
                                        <th className="p-3 text-center">Status</th>
                                        {isAdmin && <th className="p-3 text-center">Actions</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {materials.map((m) => (
                                        <tr key={m.id} className="border-b hover:bg-muted/30">
                                            <td className="p-3 font-mono text-xs">{m.material_code}</td>
                                            <td className="p-3">
                                                <div className="font-medium">{m.material_name}</div>
                                                {m.description && <div className="text-xs text-muted-foreground">{m.description}</div>}
                                            </td>
                                            <td className="p-3">{m.category}</td>
                                            <td className="p-3">{m.unit}</td>
                                            <td className="p-3 text-right">{m.min_stock_level}</td>
                                            <td className="p-3 text-center">
                                                <Badge variant={m.status === "Active" ? "default" : "secondary"}>{m.status}</Badge>
                                            </td>
                                            {isAdmin && (
                                                <td className="p-3 text-center whitespace-nowrap">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        onClick={() => {
                                                            setEditingMat(m);
                                                            setMatForm({
                                                                material_name: m.material_name,
                                                                material_code: m.material_code,
                                                                category: m.category,
                                                                unit: m.unit,
                                                                min_stock_level: String(m.min_stock_level),
                                                                description: m.description || "",
                                                                status: m.status,
                                                            });
                                                            setMatModal(true);
                                                        }}
                                                    >
                                                        <Pencil className="h-4 w-4 text-blue-600" />
                                                    </Button>
                                                    <Button size="icon" variant="ghost" onClick={() => setDeleteInfo({ type: "material", id: m.id, label: m.material_name })}>
                                                        <Trash2 className="h-4 w-4 text-red-500" />
                                                    </Button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Material Master Modal */}
            <Dialog open={matModal} onOpenChange={setMatModal}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>{editingMat ? "Edit Material" : "Add Material Master"}</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveMatMut.mutate({ ...matForm, min_stock_level: parseFloat(matForm.min_stock_level) || 0 });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Material Name *</label>
                                <input className="h-9 w-full rounded border px-2.5 text-sm" required value={matForm.material_name} onChange={(e) => setMatForm({ ...matForm, material_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Material Code *</label>
                                <input className="h-9 w-full rounded border px-2.5 text-sm" required value={matForm.material_code} onChange={(e) => setMatForm({ ...matForm, material_code: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Category</label>
                                <input className="h-9 w-full rounded border px-2.5 text-sm" value={matForm.category} onChange={(e) => setMatForm({ ...matForm, category: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Unit *</label>
                                <select className="h-9 w-full rounded border px-2.5 text-sm" value={matForm.unit} onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })}>
                                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Min Stock Level</label>
                                <input type="number" min="0" step="any" className="h-9 w-full rounded border px-2.5 text-sm" value={matForm.min_stock_level} onChange={(e) => setMatForm({ ...matForm, min_stock_level: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Status</label>
                                <select className="h-9 w-full rounded border px-2.5 text-sm" value={matForm.status} onChange={(e) => setMatForm({ ...matForm, status: e.target.value })}>
                                    <option value="Active">Active</option>
                                    <option value="Inactive">Inactive</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Description</label>
                            <textarea className="w-full rounded border p-2 text-sm" rows={2} value={matForm.description} onChange={(e) => setMatForm({ ...matForm, description: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setMatModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveMatMut.isPending}>{saveMatMut.isPending ? "Saving..." : "Save Material"}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Inward Modal */}
            <Dialog open={inwModal} onOpenChange={setInwModal}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader><DialogTitle>Material Inward Entry</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveInwMut.mutate({
                                ...inwForm,
                                quantity_received: parseFloat(inwForm.quantity_received),
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Client *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Client Name" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.client_name} onChange={(e) => setInwForm({ ...inwForm, client_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Project *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Project Name" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.project_name} onChange={(e) => setInwForm({ ...inwForm, project_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Station *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Station Name" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.station_name} onChange={(e) => setInwForm({ ...inwForm, station_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={inwForm.inward_date} onChange={(e) => setInwForm({ ...inwForm, inward_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Material *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    required
                                    placeholder="Type Material Name"
                                    className="h-9 w-full rounded border px-2 text-sm"
                                    value={inwForm.material_name}
                                    onChange={(e) => {
                                        const m = activeMaterials.find((x) => x.material_name.toLowerCase() === e.target.value.trim().toLowerCase());
                                        setInwForm({ ...inwForm, material_name: e.target.value, unit: m ? m.unit : inwForm.unit });
                                    }}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Quantity Received ({inwForm.unit}) *</label>
                                <input type="number" min="0.01" step="any" required className="h-9 w-full rounded border px-2 text-sm" value={inwForm.quantity_received} onChange={(e) => setInwForm({ ...inwForm, quantity_received: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Supplier Name</label>
                                <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.supplier_name} onChange={(e) => setInwForm({ ...inwForm, supplier_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Invoice / Challan No.</label>
                                <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.invoice_challan_no} onChange={(e) => setInwForm({ ...inwForm, invoice_challan_no: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Upload Bill / Challan</label>
                                <label className="flex h-9 items-center justify-center rounded border border-dashed cursor-pointer text-xs hover:bg-muted/40 px-2">
                                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                                    {uploadingBill ? "Uploading..." : (inwForm.bill_file_url ? "Uploaded ✓" : "Choose File")}
                                    <input type="file" className="hidden" onChange={handleBillUpload} />
                                </label>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Remarks</label>
                            <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={inwForm.remarks} onChange={(e) => setInwForm({ ...inwForm, remarks: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setInwModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveInwMut.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white">Save Inward</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Issue Modal */}
            <Dialog open={issModal} onOpenChange={setIssModal}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader><DialogTitle>Material Issue from Store</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveIssMut.mutate({
                                ...issForm,
                                issue_quantity: parseFloat(issForm.issue_quantity),
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={issForm.issue_date} onChange={(e) => setIssForm({ ...issForm, issue_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Project *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Project Name" className="h-9 w-full rounded border px-2 text-sm" value={issForm.project_name} onChange={(e) => setIssForm({ ...issForm, project_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Station *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Station Name" className="h-9 w-full rounded border px-2 text-sm" value={issForm.station_name} onChange={(e) => setIssForm({ ...issForm, station_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Material *</label>
                                <input
                                    type="text"
                                    autoComplete="off"
                                    required
                                    placeholder="Type Material Name"
                                    className="h-9 w-full rounded border px-2 text-sm"
                                    value={issForm.material_name}
                                    onChange={(e) => {
                                        const m = activeMaterials.find((x) => x.material_name.toLowerCase() === e.target.value.trim().toLowerCase());
                                        setIssForm({ ...issForm, material_name: e.target.value, unit: m ? m.unit : issForm.unit });
                                    }}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Available Stock</label>
                                <div className="h-9 flex items-center px-2.5 rounded border bg-muted/40 text-sm font-bold text-teal-700">
                                    {liveAvail ? `${liveAvail.available_stock} ${liveAvail.unit}` : "-"}
                                </div>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Issue Quantity ({issForm.unit}) *</label>
                                <input type="number" min="0.01" step="any" required className="h-9 w-full rounded border px-2 text-sm" value={issForm.issue_quantity} onChange={(e) => setIssForm({ ...issForm, issue_quantity: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Issued To (Employee/Equipment) *</label>
                                <input type="text" required className="h-9 w-full rounded border px-2 text-sm" value={issForm.issued_to} onChange={(e) => setIssForm({ ...issForm, issued_to: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Shift</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={issForm.shift} onChange={(e) => setIssForm({ ...issForm, shift: e.target.value })}>
                                    <option value="Day">Day Shift</option>
                                    <option value="Night">Night Shift</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Purpose</label>
                                <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={issForm.purpose} onChange={(e) => setIssForm({ ...issForm, purpose: e.target.value })} />
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Remarks</label>
                            <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={issForm.remarks} onChange={(e) => setIssForm({ ...issForm, remarks: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setIssModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveIssMut.isPending} className="bg-blue-600 hover:bg-blue-700 text-white">Issue Material</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Consumption Modal */}
            <Dialog open={conModal} onOpenChange={setConModal}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader><DialogTitle>Material Consumption & Reconciliation</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveConMut.mutate({
                                ...conForm,
                                equipment_name: conForm.equipment_name || null,
                                issued_quantity: parseFloat(conForm.issued_quantity) || 0,
                                actual_consumed_quantity: parseFloat(conForm.actual_consumed_quantity) || 0,
                                returned_quantity: parseFloat(conForm.returned_quantity) || 0,
                                wastage_quantity: parseFloat(conForm.wastage_quantity) || 0,
                            });
                        }}
                        className="space-y-3"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Date *</label>
                                <input type="date" required className="h-9 w-full rounded border px-2 text-sm" value={conForm.consumption_date} onChange={(e) => setConForm({ ...conForm, consumption_date: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Client *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Client Name" className="h-9 w-full rounded border px-2 text-sm" value={conForm.client_name} onChange={(e) => setConForm({ ...conForm, client_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Project *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Project Name" className="h-9 w-full rounded border px-2 text-sm" value={conForm.project_name} onChange={(e) => setConForm({ ...conForm, project_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Station *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Station Name" className="h-9 w-full rounded border px-2 text-sm" value={conForm.station_name} onChange={(e) => setConForm({ ...conForm, station_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Equipment</label>
                                <input type="text" autoComplete="off" placeholder="Type Equipment (Optional)" className="h-9 w-full rounded border px-2 text-sm" value={conForm.equipment_name} onChange={(e) => setConForm({ ...conForm, equipment_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Shift *</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={conForm.shift} onChange={(e) => setConForm({ ...conForm, shift: e.target.value })}>
                                    <option value="Day">Day Shift</option>
                                    <option value="Night">Night Shift</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Material *</label>
                                <input type="text" autoComplete="off" required placeholder="Type Material Name" className="h-9 w-full rounded border px-2 text-sm" value={conForm.material_name} onChange={(e) => setConForm({ ...conForm, material_name: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Issued Quantity</label>
                                <input type="number" min="0" step="any" className="h-9 w-full rounded border px-2 text-sm" value={conForm.issued_quantity} onChange={(e) => setConForm({ ...conForm, issued_quantity: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Actual Consumed *</label>
                                <input type="number" min="0" step="any" required className="h-9 w-full rounded border px-2 text-sm" value={conForm.actual_consumed_quantity} onChange={(e) => setConForm({ ...conForm, actual_consumed_quantity: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Returned Quantity</label>
                                <input type="number" min="0" step="any" className="h-9 w-full rounded border px-2 text-sm" value={conForm.returned_quantity} onChange={(e) => setConForm({ ...conForm, returned_quantity: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Wastage Quantity</label>
                                <input type="number" min="0" step="any" className="h-9 w-full rounded border px-2 text-sm" value={conForm.wastage_quantity} onChange={(e) => setConForm({ ...conForm, wastage_quantity: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Remarks</label>
                                <input type="text" className="h-9 w-full rounded border px-2 text-sm" value={conForm.remarks} onChange={(e) => setConForm({ ...conForm, remarks: e.target.value })} />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setConModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveConMut.isPending} className="bg-amber-600 hover:bg-amber-700 text-white">Save Consumption</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Delete Confirm Dialog */}
            <Dialog open={!!deleteInfo} onOpenChange={(o) => !o && setDeleteInfo(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Confirm Delete</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground">
                        Are you sure you want to delete <strong>{deleteInfo?.label}</strong>? This action will be audited.
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteInfo(null)}>Cancel</Button>
                        <Button variant="destructive" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate(deleteInfo)}>
                            {deleteMut.isPending ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
