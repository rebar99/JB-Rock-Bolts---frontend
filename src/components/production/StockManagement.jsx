import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    addDCPOpeningFG,
    addMPOpeningFG,
    addProdOpeningFG,
    fetchDCPDispatches,
    fetchDCPFGSummary,
    fetchDCPStageStock,
    fetchMPDispatches,
    fetchMPFGSummary,
    fetchMPStageStock,
    fetchProdDispatches,
    fetchProdFGSummary,
    fetchProdSizes,
    fetchProdStageStock,
    updateDCPOpeningFG,
    updateMPOpeningFG,
    updateProdOpeningFG,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PackageCheck, Pencil, Plus, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";

const UNIT_META = {
    coupler: {
        title: "Coupler — Stock Management",
        subtitle: "Item-Wise Packed, Dispatched, Balance Ready Stock & Stage-Wise WIP",
        emptyText: "No packed coupler stock yet.",
        modalTitle: "Add Coupler Opening Packed Stock",
    },
    micropile: {
        title: "Micropile/Umbrellapipes — Stock Management",
        subtitle: "Item-Wise Packed, Dispatched, Balance Ready Stock & Stage-Wise WIP",
        emptyText: "No ready micropile stock yet.",
        modalTitle: "Add Micropile Opening Ready Stock",
    },
    dcp: {
        title: "DCP Anchor — Stock Management",
        subtitle: "Item-Wise Packed, Dispatched, Balance Ready Stock & Stage-Wise WIP",
        emptyText: "No packed DCP Anchor stock yet.",
        modalTitle: "Add DCP Anchor Opening Packed Stock",
    },
};

const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const isPreviousMonthDate = (dateStr) => {
    if (!dateStr) return false;
    const [y, m] = dateStr.split("-").map(Number);
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth() + 1;
    return y < curY || (y === curY && m < curM);
};

export default function StockManagement({ unit = "coupler" }) {
    const qc = useQueryClient();
    const meta = UNIT_META[unit] || UNIT_META.coupler;
    const [search, setSearch] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [openModal, setOpenModal] = useState(false);
    const [editingRow, setEditingRow] = useState(null);
    const [editOpeningQty, setEditOpeningQty] = useState("");
    const [editRemarks, setEditRemarks] = useState("");

    // Coupler opening form
    const [couplerForm, setCouplerForm] = useState({ product_category: "", product_size_id: "", quantity: "", stock_date: todayISO(), remarks: "" });
    // Micropile opening form
    const [mpForm, setMpForm] = useState({ pipe_diameter: "", pipe_length: "6 mtr", quantity: "", stock_date: todayISO(), remarks: "" });
    // DCP opening form
    const [dcpForm, setDcpForm] = useState({ product_size: "", batch_number: "OPENING", quantity: "", stock_date: todayISO(), remarks: "" });

    const dateParams = useMemo(
        () => ({ from_date: fromDate || undefined, to_date: toDate || undefined }),
        [fromDate, toDate]
    );

    // Unit-isolated queries (auto-fetch every 15s)
    const { data: couplerFG = [], isError: couplerFGError, isFetching: couplerFetching, refetch: refetchCouplerFG } = useQuery({
        queryKey: ["prod-fg-summary", fromDate, toDate],
        queryFn: () => fetchProdFGSummary(dateParams),
        enabled: unit === "coupler",
        refetchInterval: 15_000,
        retry: false,
    });
    const { data: couplerSizes = [] } = useQuery({
        queryKey: ["prod-sizes", true],
        queryFn: () => fetchProdSizes(true),
        enabled: unit === "coupler",
    });
    const { data: couplerStage = [], refetch: refetchCouplerStage } = useQuery({
        queryKey: ["prod-stage-stock"],
        queryFn: fetchProdStageStock,
        enabled: unit === "coupler",
        refetchInterval: 15_000,
    });
    const { data: couplerDispatches = [] } = useQuery({
        queryKey: ["prod-dispatches"],
        queryFn: fetchProdDispatches,
        enabled: unit === "coupler",
        refetchInterval: 15_000,
    });

    const { data: mpFG = [], isError: mpFGError, isFetching: mpFetching, refetch: refetchMpFG } = useQuery({
        queryKey: ["mp-fg-summary", fromDate, toDate],
        queryFn: () => fetchMPFGSummary(dateParams),
        enabled: unit === "micropile",
        refetchInterval: 15_000,
        retry: false,
    });
    const { data: mpStage = [], refetch: refetchMpStage } = useQuery({
        queryKey: ["mp-stage-stock"],
        queryFn: () => fetchMPStageStock(),
        enabled: unit === "micropile",
        refetchInterval: 15_000,
    });
    const { data: mpDispatches = [] } = useQuery({
        queryKey: ["mp-dispatches"],
        queryFn: fetchMPDispatches,
        enabled: unit === "micropile",
        refetchInterval: 15_000,
    });

    const { data: dcpFG = [], isError: dcpFGError, isFetching: dcpFetching, refetch: refetchDcpFG } = useQuery({
        queryKey: ["dcp-fg-summary", fromDate, toDate],
        queryFn: () => fetchDCPFGSummary(dateParams),
        enabled: unit === "dcp",
        refetchInterval: 15_000,
        retry: false,
    });
    const { data: dcpStage = [], refetch: refetchDcpStage } = useQuery({
        queryKey: ["dcp-stage-stock"],
        queryFn: () => fetchDCPStageStock(),
        enabled: unit === "dcp",
        refetchInterval: 15_000,
    });
    const { data: dcpDispatches = [] } = useQuery({
        queryKey: ["dcp-dispatches"],
        queryFn: fetchDCPDispatches,
        enabled: unit === "dcp",
        refetchInterval: 15_000,
    });

    const isFetching = unit === "coupler" ? couplerFetching : unit === "micropile" ? mpFetching : dcpFetching;
    const handleRefresh = () => {
        if (unit === "coupler") {
            refetchCouplerFG();
            refetchCouplerStage();
        } else if (unit === "micropile") {
            refetchMpFG();
            refetchMpStage();
        } else {
            refetchDcpFG();
            refetchDcpStage();
        }
    };

    const couplerOpenMut = useMutation({
        mutationFn: addProdOpeningFG,
        onSuccess: (res) => {
            toast.success(`Added to ${res?.bucket || "Opening Stock"}.`);
            ["prod-fg-summary", "prod-stage-stock", "prod-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setOpenModal(false);
            setCouplerForm({ product_category: "", product_size_id: "", quantity: "", stock_date: todayISO(), remarks: "" });
        },
        onError: (e) => toast.error(e.message),
    });

    const mpOpenMut = useMutation({
        mutationFn: addMPOpeningFG,
        onSuccess: (res) => {
            toast.success(`Added to ${res?.bucket || "Opening Stock"}.`);
            ["mp-fg-summary", "mp-stage-stock", "mp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setOpenModal(false);
            setMpForm({ pipe_diameter: "", pipe_length: "6 mtr", quantity: "", stock_date: todayISO(), remarks: "" });
        },
        onError: (e) => toast.error(e.message),
    });

    const dcpOpenMut = useMutation({
        mutationFn: addDCPOpeningFG,
        onSuccess: (res) => {
            toast.success(`Added to ${res?.bucket || "Opening Stock"}.`);
            ["dcp-fg-summary", "dcp-stage-stock", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setOpenModal(false);
            setDcpForm({ product_size: "", batch_number: "OPENING", quantity: "", stock_date: todayISO(), remarks: "" });
        },
        onError: (e) => toast.error(e.message),
    });

    const editMut = useMutation({
        mutationFn: (payload) => {
            if (unit === "coupler") return updateProdOpeningFG(payload);
            if (unit === "micropile") return updateMPOpeningFG(payload);
            return updateDCPOpeningFG(payload);
        },
        onSuccess: () => {
            toast.success("Opening stock updated.");
            const keys =
                unit === "coupler"
                    ? ["prod-fg-summary", "prod-stage-stock", "prod-dashboard"]
                    : unit === "micropile"
                    ? ["mp-fg-summary", "mp-stage-stock", "mp-dashboard"]
                    : ["dcp-fg-summary", "dcp-stage-stock", "dcp-dashboard"];
            keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setEditingRow(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const openEditRow = (row) => {
        setEditingRow(row);
        setEditOpeningQty(String(row.opening_qty ?? 0));
        setEditRemarks("");
    };

    const rows = useMemo(() => {
        let raw = [];
        if (unit === "coupler") {
            if (!couplerFGError && couplerFG.length > 0) {
                raw = couplerFG;
            } else {
                // Fallback aggregation from existing endpoints if backend hasn't been restarted yet
                const fgMap = new Map();
                couplerStage
                    .filter((s) => s.stage === "finished_goods")
                    .forEach((s) => fgMap.set(s.product_size_id, s));
                const dispBySize = new Map();
                couplerDispatches.forEach((d) => {
                    const prev = dispBySize.get(d.product_size_id) || 0;
                    dispBySize.set(d.product_size_id, prev + Number(d.dispatch_qty || 0));
                });
                const seen = new Set();
                couplerSizes.forEach((sz) => {
                    seen.add(sz.id);
                    const fg = fgMap.get(sz.id);
                    const dispatched = Math.max(Number(fg?.processed_qty || 0), dispBySize.get(sz.id) || 0);
                    const balance = Number(fg?.pending_qty || 0);
                    const totalPacked = Math.max(Number(fg?.received_qty || 0), dispatched + balance);
                    raw.push({
                        product_size_id: sz.id,
                        coupler_size: sz.coupler_size,
                        product_category: sz.product_category || "Standard Coupler",
                        opening_qty: 0,
                        newly_packed_qty: totalPacked,
                        total_packed_qty: totalPacked,
                        dispatched_qty: dispatched,
                        balance_qty: balance,
                    });
                });
                fgMap.forEach((fg, sid) => {
                    if (!seen.has(sid)) {
                        const dispatched = Math.max(Number(fg.processed_qty || 0), dispBySize.get(sid) || 0);
                        const balance = Number(fg.pending_qty || 0);
                        const totalPacked = Math.max(Number(fg.received_qty || 0), dispatched + balance);
                        raw.push({
                            product_size_id: sid,
                            coupler_size: fg.coupler_size,
                            product_category: "Standard Coupler",
                            opening_qty: 0,
                            newly_packed_qty: totalPacked,
                            total_packed_qty: totalPacked,
                            dispatched_qty: dispatched,
                            balance_qty: balance,
                        });
                    }
                });
            }
        } else if (unit === "micropile") {
            if (!mpFGError && mpFG.length > 0) {
                raw = mpFG;
            } else {
                const dispByKey = new Map();
                mpDispatches.forEach((d) => {
                    const k = `${d.pipe_diameter}|||${d.pipe_length}`;
                    dispByKey.set(k, (dispByKey.get(k) || 0) + Number(d.dispatch_qty || 0));
                });
                mpStage
                    .filter((s) => s.stage === "ready_dispatch")
                    .forEach((s) => {
                        const k = `${s.pipe_diameter}|||${s.pipe_length}`;
                        const dispatched = Math.max(Number(s.dispatched_qty || 0), dispByKey.get(k) || 0);
                        const balance = Number(s.pending_qty || 0);
                        const totalPacked = Math.max(Number(s.received_qty || 0), dispatched + balance);
                        const newlyPacked = Number(s.accepted_qty || 0);
                        raw.push({
                            id: s.id,
                            pipe_diameter: s.pipe_diameter,
                            pipe_length: s.pipe_length,
                            size_label: `${s.pipe_diameter} / ${s.pipe_length}`.replace(/^\s*\/\s*|\s*\/\s*$/g, ""),
                            opening_qty: Math.max(0, totalPacked - newlyPacked),
                            newly_packed_qty: newlyPacked,
                            total_packed_qty: totalPacked,
                            dispatched_qty: dispatched,
                            balance_qty: balance,
                        });
                    });
            }
        } else {
            if (!dcpFGError && dcpFG.length > 0) {
                raw = dcpFG;
            } else {
                const dispByKey = new Map();
                dcpDispatches.forEach((d) => {
                    const k = `${d.product_size}|||${d.batch_number || ""}`;
                    dispByKey.set(k, (dispByKey.get(k) || 0) + Number(d.dispatch_qty || 0));
                });
                dcpStage
                    .filter((s) => s.stage === "finished_goods")
                    .forEach((s) => {
                        const k = `${s.product_size}|||${s.batch_number || ""}`;
                        const dispatched = Math.max(Number(s.processed_qty || 0), dispByKey.get(k) || 0);
                        const balance = Number(s.pending_qty || 0);
                        const totalPacked = Math.max(Number(s.received_qty || 0), dispatched + balance);
                        const newlyPacked = Number(s.accepted_qty || 0);
                        raw.push({
                            id: s.id,
                            product_size: s.product_size,
                            batch_number: s.batch_number,
                            opening_qty: Math.max(0, totalPacked - newlyPacked),
                            newly_packed_qty: newlyPacked,
                            total_packed_qty: totalPacked,
                            dispatched_qty: dispatched,
                            balance_qty: balance,
                        });
                    });
            }
        }

        const q = search.trim().toLowerCase();
        if (!q) return raw;
        return raw.filter((r) =>
            String(r.coupler_size || r.size_label || r.product_size || "").toLowerCase().includes(q) ||
            String(r.product_category || r.batch_number || "").toLowerCase().includes(q)
        );
    }, [unit, couplerFG, couplerFGError, couplerSizes, couplerStage, couplerDispatches, mpFG, mpFGError, mpStage, mpDispatches, dcpFG, dcpFGError, dcpStage, dcpDispatches, search]);

    const totals = useMemo(() => {
        return rows.reduce(
            (acc, r) => ({
                opening: acc.opening + Number(r.opening_qty || 0),
                newlyPacked: acc.newlyPacked + Number(r.newly_packed_qty || 0),
                totalPacked: acc.totalPacked + Number(r.total_packed_qty || 0),
                dispatched: acc.dispatched + Number(r.dispatched_qty || 0),
                balance: acc.balance + Number(r.balance_qty || 0),
            }),
            { opening: 0, newlyPacked: 0, totalPacked: 0, dispatched: 0, balance: 0 }
        );
    }, [rows]);

    return (
        <div className="space-y-6">
            {/* Header + Summary Cards */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">{meta.title}</h2>
                    <p className="text-xs text-slate-500">{meta.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 h-8 text-xs">
                        <span className="text-[11px] font-semibold text-slate-500">From</span>
                        <input
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                            className="bg-transparent text-xs text-slate-800 outline-none"
                        />
                        <span className="text-[11px] font-semibold text-slate-500 ml-1">To</span>
                        <input
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                            className="bg-transparent text-xs text-slate-800 outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => {
                                const now = new Date();
                                const y = now.getFullYear();
                                const m = now.getMonth() + 1;
                                const lastDay = new Date(y, m, 0).getDate();
                                setFromDate(`${y}-${String(m).padStart(2, "0")}-01`);
                                setToDate(`${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`);
                            }}
                            className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200"
                        >
                            This Month
                        </button>
                        {(fromDate || toDate) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFromDate("");
                                    setToDate("");
                                }}
                                className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-100"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                    <div className="relative">
                        <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search item / size..."
                            className="h-8 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={handleRefresh} disabled={isFetching} className="h-8">
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
                    </Button>
                    <Button type="button" size="sm" onClick={() => setOpenModal(true)}>
                        <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Opening Stock
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                    ["Opening Stock", totals.opening, "text-slate-900"],
                    ["Newly Packed", totals.newlyPacked, "text-blue-700"],
                    ["Total Packed", totals.totalPacked, "text-indigo-700"],
                    ["Total Dispatched", totals.dispatched, "text-amber-700"],
                    ["Pending / Balance", totals.balance, "text-emerald-700"],
                ].map(([lbl, val, cls]) => (
                    <div key={lbl} className="rounded-xl border bg-white p-3.5 shadow-sm">
                        <p className="text-[11px] font-semibold uppercase text-slate-500">{lbl}</p>
                        <p className={`mt-1 text-xl font-bold tabular-nums ${cls}`}>{val.toLocaleString("en-IN")} Nos</p>
                    </div>
                ))}
            </div>

            {/* Item-Wise Packed, Dispatched & Balance Table */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-sm font-bold text-slate-900">Item-Wise Packed, Dispatched &amp; Balance Stock</h3>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">S.No.</th>
                                <th className="px-3 py-2.5 text-left">Item / Size</th>
                                {unit !== "micropile" && (
                                    <th className="px-3 py-2.5 text-left">{unit === "coupler" ? "Category" : "Batch No"}</th>
                                )}
                                <th className="px-3 py-2.5 text-right">Opening Stock</th>
                                <th className="px-3 py-2.5 text-right">Newly Packed</th>
                                <th className="px-3 py-2.5 text-right">Total Packed</th>
                                <th className="px-3 py-2.5 text-right">Dispatched</th>
                                <th className="px-3 py-2.5 text-right">Pending / Balance</th>
                                <th className="px-3 py-2.5 text-center">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {rows.length ? rows.map((r, idx) => (
                                <tr key={r.product_size_id || r.id || idx} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 text-slate-500 tabular-nums">{idx + 1}</td>
                                    <td className="px-3 py-2.5 font-bold text-slate-900">
                                        {r.coupler_size || r.size_label || r.product_size}
                                    </td>
                                    {unit !== "micropile" && (
                                        <td className="px-3 py-2.5 text-slate-600">
                                            {unit === "coupler" ? r.product_category : (r.batch_number || "—")}
                                        </td>
                                    )}
                                    <td className="px-3 py-2.5 text-right tabular-nums">{r.opening_qty}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-blue-700">{r.newly_packed_qty}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{r.total_packed_qty}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-semibold">{r.dispatched_qty}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-700">{r.balance_qty} Nos</td>
                                    <td className="px-3 py-2.5 text-center">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => openEditRow(r)}
                                            className="h-7 px-2.5 text-[11px]"
                                        >
                                            <Pencil className="mr-1 h-3 w-3" /> Edit
                                        </Button>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={unit === "micropile" ? 8 : 9} className="p-8 text-center text-slate-400">{meta.emptyText}</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Add Opening Stock Dialog */}
            <Dialog open={openModal} onOpenChange={setOpenModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{meta.modalTitle}</DialogTitle>
                    </DialogHeader>
                    {unit === "coupler" ? (() => {
                        const categoryOptions = Array.from(
                            new Set([
                                "Standard Coupler",
                                "Non Standard Coupler",
                                ...couplerSizes.map((s) => s.product_category).filter(Boolean),
                            ])
                        );
                        const filteredSizes = couplerForm.product_category
                            ? couplerSizes.filter((s) => s.product_category === couplerForm.product_category)
                            : couplerSizes;
                        return (
                        <div className="grid gap-3 text-xs">
                            <div className="grid grid-cols-2 gap-3">
                                <label className="space-y-1">
                                    <span className="font-semibold">Product Category</span>
                                    <select
                                        value={couplerForm.product_category}
                                        onChange={(e) => {
                                            const cat = e.target.value;
                                            setCouplerForm((f) => {
                                                const curSize = couplerSizes.find((s) => String(s.id) === String(f.product_size_id));
                                                const keepSize = !cat || (curSize && curSize.product_category === cat);
                                                return { ...f, product_category: cat, product_size_id: keepSize ? f.product_size_id : "" };
                                            });
                                        }}
                                        className="h-9 w-full rounded-md border px-2 bg-white"
                                    >
                                        <option value="">-- All Categories --</option>
                                        {categoryOptions.map((cat) => (
                                            <option key={cat} value={cat}>{cat}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Coupler Size *</span>
                                    <select
                                        value={couplerForm.product_size_id}
                                        onChange={(e) => {
                                            const sid = e.target.value;
                                            const sz = couplerSizes.find((s) => String(s.id) === String(sid));
                                            setCouplerForm((f) => ({
                                                ...f,
                                                product_size_id: sid,
                                                product_category: sz?.product_category || f.product_category,
                                            }));
                                        }}
                                        className="h-9 w-full rounded-md border px-2 bg-white"
                                    >
                                        <option value="">-- Select Size --</option>
                                        {filteredSizes.map((s) => (
                                            <option key={s.id} value={s.id}>{s.coupler_size} ({s.product_category})</option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <label className="space-y-1">
                                    <span className="font-semibold">Date *</span>
                                    <input type="date" value={couplerForm.stock_date} onChange={(e) => setCouplerForm((f) => ({ ...f, stock_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Packed Qty (Nos) *</span>
                                    <input type="number" min="1" value={couplerForm.quantity} onChange={(e) => setCouplerForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="e.g. 500" className="h-9 w-full rounded-md border px-2" />
                                </label>
                            </div>
                            <div className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${isPreviousMonthDate(couplerForm.stock_date) ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-blue-50 border-blue-200 text-blue-800"}`}>
                                {isPreviousMonthDate(couplerForm.stock_date)
                                    ? "Previous Month Date → Will be added to Opening Stock"
                                    : "Current Month Date → Will be added to Newly Packed"}
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input value={couplerForm.remarks} onChange={(e) => setCouplerForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="e.g. Previous packed stock" className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                        );
                    })() : unit === "micropile" ? (
                        <div className="grid gap-3 text-xs">
                            <div className="grid grid-cols-2 gap-3">
                                <label className="space-y-1">
                                    <span className="font-semibold">Pipe Diameter *</span>
                                    <input value={mpForm.pipe_diameter} onChange={(e) => setMpForm((f) => ({ ...f, pipe_diameter: e.target.value }))} placeholder="e.g. 50 mm" className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Pipe Length *</span>
                                    <input value={mpForm.pipe_length} onChange={(e) => setMpForm((f) => ({ ...f, pipe_length: e.target.value }))} placeholder="e.g. 6 mtr" className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Date *</span>
                                    <input type="date" value={mpForm.stock_date} onChange={(e) => setMpForm((f) => ({ ...f, stock_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Ready Qty (Nos) *</span>
                                    <input type="number" min="1" value={mpForm.quantity} onChange={(e) => setMpForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="e.g. 100" className="h-9 w-full rounded-md border px-2" />
                                </label>
                            </div>
                            <div className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${isPreviousMonthDate(mpForm.stock_date) ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-blue-50 border-blue-200 text-blue-800"}`}>
                                {isPreviousMonthDate(mpForm.stock_date)
                                    ? "Previous Month Date → Will be added to Opening Stock"
                                    : "Current Month Date → Will be added to Newly Packed"}
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input value={mpForm.remarks} onChange={(e) => setMpForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="e.g. Previous ready stock" className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                    ) : (
                        <div className="grid gap-3 text-xs">
                            <div className="grid grid-cols-2 gap-3">
                                <label className="space-y-1">
                                    <span className="font-semibold">Product Size *</span>
                                    <input value={dcpForm.product_size} onChange={(e) => setDcpForm((f) => ({ ...f, product_size: e.target.value }))} placeholder="e.g. 32 mm" className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Batch Number</span>
                                    <input value={dcpForm.batch_number} onChange={(e) => setDcpForm((f) => ({ ...f, batch_number: e.target.value }))} placeholder="OPENING" className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Date *</span>
                                    <input type="date" value={dcpForm.stock_date} onChange={(e) => setDcpForm((f) => ({ ...f, stock_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Packed Qty (Nos) *</span>
                                    <input type="number" min="1" value={dcpForm.quantity} onChange={(e) => setDcpForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="e.g. 250" className="h-9 w-full rounded-md border px-2" />
                                </label>
                            </div>
                            <div className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${isPreviousMonthDate(dcpForm.stock_date) ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-blue-50 border-blue-200 text-blue-800"}`}>
                                {isPreviousMonthDate(dcpForm.stock_date)
                                    ? "Previous Month Date → Will be added to Opening Stock"
                                    : "Current Month Date → Will be added to Newly Packed"}
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input value={dcpForm.remarks} onChange={(e) => setDcpForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="e.g. Previous packed stock" className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpenModal(false)}>Cancel</Button>
                        <Button
                            type="button"
                            disabled={couplerOpenMut.isPending || mpOpenMut.isPending || dcpOpenMut.isPending}
                            onClick={() => {
                                if (unit === "coupler") {
                                    couplerOpenMut.mutate({
                                        product_size_id: Number(couplerForm.product_size_id),
                                        quantity: Number(couplerForm.quantity || 0),
                                        stock_date: couplerForm.stock_date || null,
                                        remarks: couplerForm.remarks || null,
                                    });
                                } else if (unit === "micropile") {
                                    mpOpenMut.mutate({
                                        pipe_diameter: mpForm.pipe_diameter,
                                        pipe_length: mpForm.pipe_length || "6 mtr",
                                        quantity: Number(mpForm.quantity || 0),
                                        stock_date: mpForm.stock_date || null,
                                        remarks: mpForm.remarks || null,
                                    });
                                } else {
                                    dcpOpenMut.mutate({
                                        product_size: dcpForm.product_size,
                                        batch_number: dcpForm.batch_number || "OPENING",
                                        quantity: Number(dcpForm.quantity || 0),
                                        stock_date: dcpForm.stock_date || null,
                                        remarks: dcpForm.remarks || null,
                                    });
                                }
                            }}
                        >
                            Save Stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Edit Opening Stock Dialog */}
            <Dialog open={Boolean(editingRow)} onOpenChange={(val) => !val && setEditingRow(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Edit Opening Stock — {editingRow ? (editingRow.coupler_size || editingRow.size_label || editingRow.product_size) : ""}
                        </DialogTitle>
                    </DialogHeader>
                    {editingRow && (() => {
                        const newOpen = Math.max(0, Number(editOpeningQty || 0));
                        const newTotal = newOpen + Number(editingRow.newly_packed_qty || 0);
                        const newBal = newTotal - Number(editingRow.dispatched_qty || 0);
                        return (
                            <div className="grid gap-3 text-xs">
                                <div className="grid grid-cols-3 gap-2 rounded-lg border bg-slate-50 p-2.5 text-center">
                                    <div>
                                        <p className="text-[10px] text-slate-500">Newly Packed</p>
                                        <p className="font-bold text-blue-700">{editingRow.newly_packed_qty}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] text-slate-500">Dispatched</p>
                                        <p className="font-bold text-amber-700">{editingRow.dispatched_qty}</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] text-slate-500">New Balance</p>
                                        <p className={`font-bold ${newBal < 0 ? "text-rose-600" : "text-emerald-700"}`}>{newBal} Nos</p>
                                    </div>
                                </div>
                                <label className="space-y-1">
                                    <span className="font-semibold">Opening Packed Stock (Nos) *</span>
                                    <input
                                        type="number"
                                        min="0"
                                        value={editOpeningQty}
                                        onChange={(e) => setEditOpeningQty(e.target.value)}
                                        className="h-9 w-full rounded-md border px-2"
                                    />
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Remarks</span>
                                    <input
                                        value={editRemarks}
                                        onChange={(e) => setEditRemarks(e.target.value)}
                                        placeholder="Optional reason for edit"
                                        className="h-9 w-full rounded-md border px-2"
                                    />
                                </label>
                            </div>
                        );
                    })()}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>Cancel</Button>
                        <Button
                            type="button"
                            disabled={editMut.isPending}
                            onClick={() => {
                                const qty = Number(editOpeningQty);
                                if (Number.isNaN(qty) || qty < 0) {
                                    toast.error("Opening stock must be 0 or greater.");
                                    return;
                                }
                                if (unit === "coupler") {
                                    editMut.mutate({ product_size_id: editingRow.product_size_id, quantity: qty, remarks: editRemarks || null });
                                } else if (unit === "micropile") {
                                    editMut.mutate({ pipe_diameter: editingRow.pipe_diameter, pipe_length: editingRow.pipe_length, quantity: qty, remarks: editRemarks || null });
                                } else {
                                    editMut.mutate({ product_size: editingRow.product_size, batch_number: editingRow.batch_number || "OPENING", quantity: qty, remarks: editRemarks || null });
                                }
                            }}
                        >
                            {editMut.isPending ? "Saving..." : "Save Changes"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
