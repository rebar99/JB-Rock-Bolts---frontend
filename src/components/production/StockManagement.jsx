import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    addDCPOpeningFG,
    addMPOpeningFG,
    addProdOpeningFG,
    createDCPDispatch,
    createMPDispatch,
    createProdDispatch,
    fetchDCPDispatches,
    fetchDCPFGSummary,
    fetchDCPEntries,
    fetchDCPStageStock,
    fetchMPDispatches,
    fetchMPFGSummary,
    fetchMPPainting,
    fetchMPStageStock,
    fetchProdDispatches,
    fetchProdFGSummary,
    fetchProdPacking,
    fetchProdSizes,
    fetchProdStageLedger,
    fetchProdStageStock,
    updateDCPOpeningFG,
    updateMPOpeningFG,
    updateProdOpeningFG,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { StickyScrollArea } from "@/components/StickyScrollArea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Eye, FilterX, PackageCheck, Pencil, Plus, RefreshCw, Search, Truck } from "lucide-react";
import { toast } from "sonner";
import CouplerStockManagement from "@/components/production/CouplerStockManagement";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const STOCK_DEFAULT_WIDTHS = {
    sno: 65,
    item_size: 165,
    batch: 145,
    opening: 145,
    newly_packed: 145,
    total_packed: 145,
    dispatched: 135,
    balance: 165,
    action: 255,
};

const SEMI_WIP_WIDTHS = {
    sno: 65,
    item_size: 175,
    stage: 165,
    received: 135,
    processed: 135,
    accepted: 135,
    rejected: 135,
    pending: 165,
};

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
    if (unit === "coupler") {
        return <CouplerStockManagement />;
    }
    const qc = useQueryClient();
    const meta = UNIT_META[unit] || UNIT_META.coupler;
    const [activeTab, setActiveTab] = useState("semi"); // semi | final
    const [search, setSearch] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const { widths: colWidths, startResize: startColResize } = useResizableColumns(`colw:stock-${unit}-v1`, STOCK_DEFAULT_WIDTHS);
    const { widths: semiWidths, startResize: startSemiResize } = useResizableColumns(`colw:stock-semi-${unit}-v1`, SEMI_WIP_WIDTHS);
    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearAllColFilters } = useColumnFilters();
    const { filters: semiFilters, setFilter: setSemiFilter, clearAllFilters: clearAllSemiFilters } = useColumnFilters();
    const [openModal, setOpenModal] = useState(false);
    const [editingRow, setEditingRow] = useState(null);
    const [editOpeningQty, setEditOpeningQty] = useState("");
    const [editRemarks, setEditRemarks] = useState("");
    const [viewingRow, setViewingRow] = useState(null);
    const [viewTab, setViewTab] = useState("all");
    const [viewShowAllDates, setViewShowAllDates] = useState(false);
    const [dispatchingRow, setDispatchingRow] = useState(null);
    const [dispatchForm, setDispatchForm] = useState({
        dispatch_date: todayISO(),
        customer_name: "",
        customer_po_number: "",
        dispatch_qty: "",
        vehicle_number: "",
        transporter_name: "",
        challan_number: "",
        remarks: "",
    });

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

    const openViewRow = (row) => {
        setViewingRow(row);
        setViewTab("all");
        setViewShowAllDates(false);
    };

    const dispatchMut = useMutation({
        mutationFn: (payload) => {
            if (unit === "coupler") return createProdDispatch(payload);
            if (unit === "micropile") return createMPDispatch(payload);
            return createDCPDispatch(payload);
        },
        onSuccess: () => {
            toast.success("Material dispatched & stock updated.");
            const keys =
                unit === "coupler"
                    ? ["prod-dispatches", "prod-fg-summary", "prod-stage-stock", "prod-fg-ledger", "prod-dashboard"]
                    : unit === "micropile"
                    ? ["mp-dispatches", "mp-fg-summary", "mp-stage-stock", "mp-dashboard"]
                    : ["dcp-dispatches", "dcp-fg-summary", "dcp-stage-stock", "dcp-dashboard"];
            keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setDispatchingRow(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const openDispatchRow = (row) => {
        setDispatchingRow(row);
        setDispatchForm({
            dispatch_date: todayISO(),
            customer_name: "",
            customer_po_number: "",
            dispatch_qty: "",
            vehicle_number: "",
            transporter_name: "",
            challan_number: "",
            remarks: "",
        });
    };

    // History queries (fetched on-demand when View modal is open)
    const { data: viewCouplerLedger = [], isFetching: viewCouplerLedgerLoading } = useQuery({
        queryKey: ["prod-fg-ledger", viewingRow?.product_size_id],
        queryFn: () => fetchProdStageLedger({ stage: "finished_goods", product_size_id: viewingRow.product_size_id }),
        enabled: unit === "coupler" && Boolean(viewingRow?.product_size_id),
    });
    const { data: viewCouplerPacking = [], isFetching: viewCouplerPackingLoading } = useQuery({
        queryKey: ["prod-packing-all"],
        queryFn: fetchProdPacking,
        enabled: unit === "coupler" && Boolean(viewingRow),
    });
    const { data: viewMpPainting = [], isFetching: viewMpPaintingLoading } = useQuery({
        queryKey: ["mp-painting-all"],
        queryFn: fetchMPPainting,
        enabled: unit === "micropile" && Boolean(viewingRow),
    });
    const { data: viewDcpPacking = [], isFetching: viewDcpPackingLoading } = useQuery({
        queryKey: ["dcp-packing-all"],
        queryFn: () => fetchDCPEntries({ stage: "packing" }),
        enabled: unit === "dcp" && Boolean(viewingRow),
    });

    const viewLoading =
        unit === "coupler"
            ? viewCouplerLedgerLoading || viewCouplerPackingLoading
            : unit === "micropile"
            ? viewMpPaintingLoading
            : viewDcpPackingLoading;

    const viewActivities = useMemo(() => {
        if (!viewingRow) return [];
        const items = [];

        if (unit === "coupler") {
            const packMap = new Map(viewCouplerPacking.map((p) => [p.id, p]));
            const dispMap = new Map(couplerDispatches.map((d) => [d.id, d]));

            viewCouplerLedger.forEach((led) => {
                const qty = Number(led.qty_change || 0);
                let rawRemarks = (led.remarks || "").trim();
                let entryDate = led.created_at ? String(led.created_at).slice(0, 10) : "";
                const dateMatch = rawRemarks.match(/^\[(\d{4}-\d{2}-\d{2})\]\s*(.*)$/);
                if (dateMatch) {
                    entryDate = dateMatch[1];
                    rawRemarks = dateMatch[2] || "";
                }

                let category = qty >= 0 ? "added" : "dispatched";
                let typeLabel = "Stock Update";
                let details = rawRemarks;
                let actor = led.created_by || "—";

                if (led.reference_type === "OpeningStock") {
                    category = "added";
                    typeLabel = qty < 0 || rawRemarks.toLowerCase().includes("edited") ? "Opening Edit" : "Opening Stock";
                } else if (led.reference_type === "ManualPacked") {
                    category = "added";
                    typeLabel = "Manual Added";
                } else if (led.reference_type === "Packing") {
                    category = "added";
                    typeLabel = "Packing";
                    const pk = packMap.get(led.reference_id);
                    if (pk) {
                        if (pk.packing_date) entryDate = String(pk.packing_date).slice(0, 10);
                        const parts = [
                            pk.packing_number ? `Pack #${pk.packing_number}` : null,
                            pk.batch_number ? `Batch: ${pk.batch_number}` : null,
                            pk.customer_name ? `Order: ${pk.customer_name}` : null,
                            pk.remarks || rawRemarks || null,
                        ].filter(Boolean);
                        details = parts.join(" • ");
                        actor = pk.employee_name || pk.created_by || actor;
                    }
                } else if (led.reference_type === "Dispatch" || led.tx_type === "OUT") {
                    category = "dispatched";
                    typeLabel = "Dispatched";
                    const dp = dispMap.get(led.reference_id);
                    if (dp) {
                        if (dp.dispatch_date) entryDate = String(dp.dispatch_date).slice(0, 10);
                        const parts = [
                            dp.customer_name ? `Party: ${dp.customer_name}` : null,
                            dp.challan_number ? `Challan: ${dp.challan_number}` : null,
                            dp.customer_po_number ? `PO: ${dp.customer_po_number}` : null,
                            dp.vehicle_number ? `Veh: ${dp.vehicle_number}` : null,
                            dp.remarks || null,
                        ].filter(Boolean);
                        details = parts.join(" • ");
                        actor = dp.created_by || actor;
                    }
                }

                items.push({
                    id: `led-${led.id}`,
                    date: entryDate,
                    sortTs: led.created_at || entryDate,
                    sortId: led.id,
                    category,
                    typeLabel,
                    qtyChange: qty,
                    balanceAfter: led.balance_after,
                    details: details || "—",
                    actor,
                });
            });
        } else if (unit === "micropile") {
            viewMpPainting
                .filter((p) => p.pipe_diameter === viewingRow.pipe_diameter && p.pipe_length === viewingRow.pipe_length && Number(p.accepted_qty || 0) > 0)
                .forEach((p) => {
                    items.push({
                        id: `mp-paint-${p.id}`,
                        date: p.painting_date ? String(p.painting_date).slice(0, 10) : "",
                        sortTs: p.painting_date || "",
                        sortId: p.id,
                        category: "added",
                        typeLabel: "Painting / Ready",
                        qtyChange: Number(p.accepted_qty || 0),
                        balanceAfter: null,
                        details: [p.paint_type, p.paint_colour, p.shift_name, p.remarks].filter(Boolean).join(" • ") || "—",
                        actor: p.operator_name || "—",
                    });
                });
            mpDispatches
                .filter((d) => d.pipe_diameter === viewingRow.pipe_diameter && d.pipe_length === viewingRow.pipe_length)
                .forEach((d) => {
                    items.push({
                        id: `mp-disp-${d.id}`,
                        date: d.dispatch_date ? String(d.dispatch_date).slice(0, 10) : "",
                        sortTs: d.dispatch_date || "",
                        sortId: d.id,
                        category: "dispatched",
                        typeLabel: "Dispatched",
                        qtyChange: -Math.abs(Number(d.dispatch_qty || 0)),
                        balanceAfter: d.pending_qty ?? null,
                        details: [
                            d.customer_name ? `Party: ${d.customer_name}` : null,
                            d.challan_number ? `Challan: ${d.challan_number}` : null,
                            d.customer_po_number ? `PO: ${d.customer_po_number}` : null,
                            d.vehicle_number ? `Veh: ${d.vehicle_number}` : null,
                            d.remarks || null,
                        ].filter(Boolean).join(" • ") || "—",
                        actor: "—",
                    });
                });
        } else {
            viewDcpPacking
                .filter((p) => p.product_size === viewingRow.product_size && (p.batch_number || "") === (viewingRow.batch_number || "") && Number(p.accepted_qty || 0) > 0)
                .forEach((p) => {
                    items.push({
                        id: `dcp-pack-${p.id}`,
                        date: p.production_date ? String(p.production_date).slice(0, 10) : "",
                        sortTs: p.production_date || "",
                        sortId: p.id,
                        category: "added",
                        typeLabel: "Packing",
                        qtyChange: Number(p.accepted_qty || 0),
                        balanceAfter: null,
                        details: [p.shift_name, p.machine_name, p.remarks].filter(Boolean).join(" • ") || "—",
                        actor: p.operator_name || p.created_by || "—",
                    });
                });
            dcpDispatches
                .filter((d) => d.product_size === viewingRow.product_size && (d.batch_number || "") === (viewingRow.batch_number || ""))
                .forEach((d) => {
                    items.push({
                        id: `dcp-disp-${d.id}`,
                        date: d.dispatch_date ? String(d.dispatch_date).slice(0, 10) : "",
                        sortTs: d.dispatch_date || "",
                        sortId: d.id,
                        category: "dispatched",
                        typeLabel: "Dispatched",
                        qtyChange: -Math.abs(Number(d.dispatch_qty || 0)),
                        balanceAfter: d.pending_qty ?? null,
                        details: [
                            d.customer_name ? `Party: ${d.customer_name}` : null,
                            d.challan_number ? `Challan: ${d.challan_number}` : null,
                            d.customer_po_number ? `PO: ${d.customer_po_number}` : null,
                            d.vehicle_number ? `Veh: ${d.vehicle_number}` : null,
                            d.remarks || null,
                        ].filter(Boolean).join(" • ") || "—",
                        actor: d.created_by || "—",
                    });
                });
        }

        const filteredByDate = (!viewShowAllDates && (fromDate || toDate))
            ? items.filter((it) => {
                if (!it.date) return true;
                if (fromDate && it.date < fromDate) return false;
                if (toDate && it.date > toDate) return false;
                return true;
            })
            : items;

        return filteredByDate.sort((a, b) => {
            if (b.date !== a.date) return (b.date || "").localeCompare(a.date || "");
            return (b.sortId || 0) - (a.sortId || 0);
        });
    }, [viewingRow, unit, viewCouplerLedger, viewCouplerPacking, couplerDispatches, viewMpPainting, mpDispatches, viewDcpPacking, dcpDispatches, fromDate, toDate, viewShowAllDates]);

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

    const stockAccessors = useMemo(() => ({
        item_size: (r) => r.coupler_size || r.size_label || r.product_size || "—",
        batch: (r) => (unit === "coupler" ? r.product_category : (r.batch_number || "—")),
        opening_qty: (r) => Number(r.opening_qty ?? 0),
        newly_packed_qty: (r) => Number(r.newly_packed_qty ?? 0),
        total_packed_qty: (r) => Number(r.total_packed_qty ?? 0),
        dispatched_qty: (r) => Number(r.dispatched_qty ?? 0),
        balance_qty: (r) => Number(r.balance_qty ?? 0),
    }), [unit]);

    const colFilteredRows = useMemo(() => {
        const entries = Object.entries(colFilters);
        if (!entries.length) return rows;
        return rows.filter((r) =>
            entries.every(([key, allowed]) => {
                const raw = stockAccessors[key]?.(r);
                const val = raw == null || raw === "" ? "—" : String(raw);
                return allowed.has(val);
            })
        );
    }, [rows, colFilters, stockAccessors]);

    const { sortedRows: displayRows, sortConfig, setSort } = useSortableRows(colFilteredRows);
    const activeFilterCount = Object.keys(colFilters).length;

    const semiRawRows = useMemo(() => {
        const src = unit === "micropile"
            ? mpStage.filter((s) => s.stage !== "ready_dispatch").map((s) => ({
                id: s.id,
                item_size: `${s.pipe_diameter || ""} / ${s.pipe_length || ""}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") || "—",
                stage: (s.stage || "").replace(/_/g, " "),
                received_qty: Number(s.received_qty || 0),
                processed_qty: Number(s.processed_qty || 0),
                accepted_qty: Number(s.accepted_qty || 0),
                rejected_qty: Number(s.rejected_qty || 0),
                pending_qty: Number(s.pending_qty || 0),
            }))
            : dcpStage.filter((s) => s.stage !== "finished_goods").map((s) => ({
                id: s.id,
                item_size: `${s.product_size || ""}${s.batch_number ? ` / ${s.batch_number}` : ""}` || "—",
                stage: (s.stage || "").replace(/_/g, " "),
                received_qty: Number(s.received_qty || 0),
                processed_qty: Number(s.processed_qty || 0),
                accepted_qty: Number(s.accepted_qty || 0),
                rejected_qty: Number(s.rejected_qty || 0),
                pending_qty: Number(s.pending_qty || 0),
            }));
        const q = search.trim().toLowerCase();
        if (!q) return src;
        return src.filter((r) =>
            r.item_size.toLowerCase().includes(q) || r.stage.toLowerCase().includes(q)
        );
    }, [unit, mpStage, dcpStage, search]);

    const semiFilteredRows = useMemo(() => {
        const entries = Object.entries(semiFilters);
        if (!entries.length) return semiRawRows;
        return semiRawRows.filter((r) =>
            entries.every(([key, allowed]) => {
                const raw = r[key];
                const val = raw == null || raw === "" ? "—" : String(raw);
                return allowed.has(val);
            })
        );
    }, [semiRawRows, semiFilters]);

    const { sortedRows: semiDisplayRows, sortConfig: semiSortConfig, setSort: setSemiSort } = useSortableRows(semiFilteredRows);
    const semiActiveFilterCount = Object.keys(semiFilters).length;

    const semiTotals = useMemo(() => semiDisplayRows.reduce(
        (acc, r) => ({
            received: acc.received + r.received_qty,
            processed: acc.processed + r.processed_qty,
            accepted: acc.accepted + r.accepted_qty,
            rejected: acc.rejected + r.rejected_qty,
            pending: acc.pending + r.pending_qty,
        }),
        { received: 0, processed: 0, accepted: 0, rejected: 0, pending: 0 }
    ), [semiDisplayRows]);

    const totals = useMemo(() => {
        return displayRows.reduce(
            (acc, r) => ({
                opening: acc.opening + Number(r.opening_qty || 0),
                newlyPacked: acc.newlyPacked + Number(r.newly_packed_qty || 0),
                totalPacked: acc.totalPacked + Number(r.total_packed_qty || 0),
                dispatched: acc.dispatched + Number(r.dispatched_qty || 0),
                balance: acc.balance + Number(r.balance_qty || 0),
            }),
            { opening: 0, newlyPacked: 0, totalPacked: 0, dispatched: 0, balance: 0 }
        );
    }, [displayRows]);

    return (
        <div className="space-y-6">
            {/* 1. Stock Management Tabs (Full-Width Top) */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border bg-slate-100 p-1.5">
                <button
                    type="button"
                    onClick={() => setActiveTab("semi")}
                    className={`w-full rounded-lg px-4 py-2.5 text-sm font-bold transition ${
                        activeTab === "semi" ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                    }`}
                >
                    Semi Finished Stock
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab("final")}
                    className={`w-full rounded-lg px-4 py-2.5 text-sm font-bold transition ${
                        activeTab === "final" ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                    }`}
                >
                    Final Finished Stock
                </button>
            </div>

            {/* Header + Summary Cards */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">
                        {unit === "micropile" ? "Micropile/Umbrellapipes" : "DCP Anchor"} —{" "}
                        {activeTab === "semi" ? "Semi Finished Stock" : "Final Finished Stock"}
                    </h2>
                    <p className="text-xs text-slate-500">
                        {activeTab === "semi"
                            ? "Stage-Wise Work-In-Progress (WIP) Stock Summary"
                            : "Packed, Dispatched & Available Ready Stock"}
                    </p>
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
                </div>
            </div>

            {activeTab === "semi" ? (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                            ["Total Semi Finished Stock", semiTotals.pending, "text-blue-700"],
                            ["Total Received (WIP)", semiTotals.received, "text-indigo-700"],
                            ["Total Accepted (WIP)", semiTotals.accepted, "text-emerald-700"],
                            ["Rejected Qty", semiTotals.rejected, "text-rose-700"],
                        ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="rounded-xl border bg-white p-3.5 shadow-sm">
                                <p className="text-[11px] font-semibold uppercase text-slate-500">{lbl}</p>
                                <p className={`mt-1 text-xl font-bold tabular-nums ${cls}`}>{val.toLocaleString("en-IN")} Nos</p>
                            </div>
                        ))}
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm">
                        <div className="rounded-t-xl border-b bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-base font-bold text-slate-900">Semi Finished Stock (Stage-Wise WIP)</span>
                            {semiActiveFilterCount > 0 && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={clearAllSemiFilters}
                                    className="h-7 px-2.5 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                                >
                                    <FilterX className="mr-1 h-3.5 w-3.5" /> Clear Filters ({semiActiveFilterCount})
                                </Button>
                            )}
                        </div>
                        <StickyScrollArea>
                            <table className="w-full text-sm border-collapse">
                                <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 text-xs font-bold uppercase tracking-wider">
                                    <tr>
                                        <th style={{ width: semiWidths.sno, minWidth: semiWidths.sno, maxWidth: semiWidths.sno }} className="relative select-none px-3 py-3 text-center">
                                            <span>S.No.</span>
                                            <div onMouseDown={startSemiResize("sno")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                                <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                            </div>
                                        </th>
                                        <FilterableHeader label="Item / Size" columnKey="item_size" width={semiWidths.item_size} onResizeStart={startSemiResize("item_size")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.item_size} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Stage / Process" columnKey="stage" width={semiWidths.stage} onResizeStart={startSemiResize("stage")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.stage} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Received" columnKey="received_qty" type="number" width={semiWidths.received} onResizeStart={startSemiResize("received")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.received_qty} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Processed" columnKey="processed_qty" type="number" width={semiWidths.processed} onResizeStart={startSemiResize("processed")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.processed_qty} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Accepted" columnKey="accepted_qty" type="number" width={semiWidths.accepted} onResizeStart={startSemiResize("accepted")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.accepted_qty} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Rejected" columnKey="rejected_qty" type="number" width={semiWidths.rejected} onResizeStart={startSemiResize("rejected")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.rejected_qty} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Available / Pending" columnKey="pending_qty" type="number" width={semiWidths.pending} onResizeStart={startSemiResize("pending")} sortConfig={semiSortConfig} setSort={setSemiSort} rows={semiRawRows} filterValue={semiFilters.pending_qty} onApplyFilter={setSemiFilter} className="px-3 py-3" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {semiDisplayRows.length ? semiDisplayRows.map((r, idx) => (
                                        <tr key={r.id || idx} className="hover:bg-slate-50">
                                            <td className="px-3 py-3 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                                            <td className="px-3 py-3 text-center font-bold text-slate-900">{r.item_size}</td>
                                            <td className="px-3 py-3 text-center capitalize font-medium text-slate-700">{r.stage}</td>
                                            <td className="px-3 py-3 text-center tabular-nums">{r.received_qty} Nos</td>
                                            <td className="px-3 py-3 text-center tabular-nums text-blue-700 font-semibold">{r.processed_qty} Nos</td>
                                            <td className="px-3 py-3 text-center tabular-nums text-indigo-700 font-semibold">{r.accepted_qty} Nos</td>
                                            <td className="px-3 py-3 text-center tabular-nums text-rose-700 font-semibold">{r.rejected_qty} Nos</td>
                                            <td className="px-3 py-3 text-center tabular-nums font-bold text-emerald-700">{r.pending_qty} Nos</td>
                                        </tr>
                                    )) : (
                                        <tr><td colSpan={8} className="p-8 text-center text-slate-400">No semi finished WIP stock found.</td></tr>
                                    )}
                                </tbody>
                                {semiDisplayRows.length > 0 && (
                                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                                        <tr>
                                            <td colSpan={3} className="px-3 py-3 text-right uppercase tracking-wider text-xs text-slate-700">
                                                Total ({semiDisplayRows.length} Rows)
                                            </td>
                                            <td className="px-3 py-3 text-center tabular-nums">
                                                {semiDisplayRows.reduce((s, r) => s + Number(r.received_qty || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center tabular-nums text-blue-700">
                                                {semiDisplayRows.reduce((s, r) => s + Number(r.processed_qty || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center tabular-nums text-indigo-700">
                                                {semiDisplayRows.reduce((s, r) => s + Number(r.accepted_qty || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center tabular-nums text-rose-700">
                                                {semiDisplayRows.reduce((s, r) => s + Number(r.rejected_qty || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center tabular-nums text-emerald-700">
                                                {semiDisplayRows.reduce((s, r) => s + Number(r.pending_qty || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </StickyScrollArea>
                    </div>
                </>
            ) : (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                            ["Total Final Finished Stock", totals.balance, "text-emerald-700"],
                            ["Opening Stock", totals.opening, "text-slate-900"],
                            ["Newly Packed", totals.newlyPacked, "text-blue-700"],
                            ["Total Dispatched", totals.dispatched, "text-amber-700"],
                        ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="rounded-xl border bg-white p-3.5 shadow-sm">
                                <p className="text-[11px] font-semibold uppercase text-slate-500">{lbl}</p>
                                <p className={`mt-1 text-xl font-bold tabular-nums ${cls}`}>{val.toLocaleString("en-IN")} Nos</p>
                            </div>
                        ))}
                    </div>

                    <div className="flex justify-end">
                        <Button type="button" size="sm" variant="outline" onClick={() => setOpenModal(true)}>
                            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Opening Stock
                        </Button>
                    </div>

            {/* Item-Wise Packed, Dispatched & Balance Table */}
            <div className="rounded-xl border bg-white shadow-sm">
                <div className="rounded-t-xl border-b bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <PackageCheck className="h-4 w-4 text-emerald-600" />
                        <h3 className="text-base font-bold text-slate-900">Item-Wise Packed, Dispatched &amp; Balance Stock</h3>
                    </div>
                    {activeFilterCount > 0 && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={clearAllColFilters}
                            className="h-7 px-2.5 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                            <FilterX className="mr-1 h-3.5 w-3.5" /> Clear Filters ({activeFilterCount})
                        </Button>
                    )}
                </div>
                <StickyScrollArea>
                    <table className="w-full text-sm border-collapse">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 text-xs font-bold uppercase tracking-wider">
                            <tr>
                                <th style={{ width: colWidths.sno, minWidth: colWidths.sno, maxWidth: colWidths.sno }} className="relative select-none px-3 py-3 text-center">
                                    <span>S.No.</span>
                                    <div onMouseDown={startColResize("sno")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                        <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                    </div>
                                </th>
                                <FilterableHeader label="Item / Size" columnKey="item_size" accessor={stockAccessors.item_size} width={colWidths.item_size} onResizeStart={startColResize("item_size")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.item_size} onApplyFilter={setColFilter} className="px-3 py-3" />
                                {unit !== "micropile" && (
                                    <FilterableHeader label={unit === "coupler" ? "Category" : "Batch No"} columnKey="batch" accessor={stockAccessors.batch} width={colWidths.batch} onResizeStart={startColResize("batch")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.batch} onApplyFilter={setColFilter} className="px-3 py-3" />
                                )}
                                <FilterableHeader label="Opening Stock" columnKey="opening_qty" type="number" accessor={stockAccessors.opening_qty} width={colWidths.opening} onResizeStart={startColResize("opening")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.opening_qty} onApplyFilter={setColFilter} className="px-3 py-3" />
                                <FilterableHeader label="Newly Packed" columnKey="newly_packed_qty" type="number" accessor={stockAccessors.newly_packed_qty} width={colWidths.newly_packed} onResizeStart={startColResize("newly_packed")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.newly_packed_qty} onApplyFilter={setColFilter} className="px-3 py-3" />
                                <FilterableHeader label="Total Packed" columnKey="total_packed_qty" type="number" accessor={stockAccessors.total_packed_qty} width={colWidths.total_packed} onResizeStart={startColResize("total_packed")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.total_packed_qty} onApplyFilter={setColFilter} className="px-3 py-3" />
                                <FilterableHeader label="Dispatched" columnKey="dispatched_qty" type="number" accessor={stockAccessors.dispatched_qty} width={colWidths.dispatched} onResizeStart={startColResize("dispatched")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.dispatched_qty} onApplyFilter={setColFilter} className="px-3 py-3" />
                                <FilterableHeader label="Pending / Balance" columnKey="balance_qty" type="number" accessor={stockAccessors.balance_qty} width={colWidths.balance} onResizeStart={startColResize("balance")} sortConfig={sortConfig} setSort={setSort} rows={rows} filterValue={colFilters.balance_qty} onApplyFilter={setColFilter} className="px-3 py-3" />
                                <th style={{ width: colWidths.action, minWidth: colWidths.action, maxWidth: colWidths.action }} className="relative select-none px-3 py-3 text-center">
                                    <span>Action</span>
                                    <div onMouseDown={startColResize("action")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                        <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                    </div>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {displayRows.length ? displayRows.map((r, idx) => (
                                <tr key={r.product_size_id || r.id || idx} className="hover:bg-slate-50">
                                    <td className="px-3 py-3 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                                    <td className="px-3 py-3 text-center font-bold text-slate-900">
                                        {r.coupler_size || r.size_label || r.product_size}
                                    </td>
                                    {unit !== "micropile" && (
                                        <td className="px-3 py-3 text-center text-slate-600">
                                            {unit === "coupler" ? r.product_category : (r.batch_number || "—")}
                                        </td>
                                    )}
                                    <td className="px-3 py-3 text-center tabular-nums">{r.opening_qty} Nos</td>
                                    <td className="px-3 py-3 text-center tabular-nums text-blue-700 font-semibold">{r.newly_packed_qty} Nos</td>
                                    <td className="px-3 py-3 text-center tabular-nums font-semibold">{r.total_packed_qty} Nos</td>
                                    <td className="px-3 py-3 text-center tabular-nums text-amber-700 font-semibold">{r.dispatched_qty} Nos</td>
                                    <td className="px-3 py-3 text-center tabular-nums font-bold text-emerald-700">{r.balance_qty} Nos</td>
                                    <td className="px-3 py-3 text-center">
                                        <div className="inline-flex items-center justify-center gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => openViewRow(r)}
                                                className="h-8 px-3 text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                                            >
                                                <Eye className="mr-1 h-3.5 w-3.5" /> View
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => openEditRow(r)}
                                                className="h-8 px-3 text-xs"
                                            >
                                                <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={Number(r.balance_qty || 0) <= 0}
                                                onClick={() => openDispatchRow(r)}
                                                className="h-8 px-3 text-xs text-amber-700 border-amber-200 hover:bg-amber-50 disabled:opacity-40"
                                            >
                                                <Truck className="mr-1 h-3.5 w-3.5" /> Dispatch
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={unit === "micropile" ? 8 : 9} className="p-8 text-center text-slate-400">{meta.emptyText}</td></tr>
                            )}
                        </tbody>
                        {displayRows.length > 0 && (
                            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                                <tr>
                                    <td colSpan={unit === "micropile" ? 2 : 3} className="px-3 py-3 text-right uppercase tracking-wider text-xs text-slate-700">
                                        Total ({displayRows.length} Items)
                                    </td>
                                    <td className="px-3 py-3 text-center tabular-nums">
                                        {displayRows.reduce((s, r) => s + Number(r.opening_qty || 0), 0).toLocaleString("en-IN")} Nos
                                    </td>
                                    <td className="px-3 py-3 text-center tabular-nums text-blue-700">
                                        {displayRows.reduce((s, r) => s + Number(r.newly_packed_qty || 0), 0).toLocaleString("en-IN")} Nos
                                    </td>
                                    <td className="px-3 py-3 text-center tabular-nums">
                                        {displayRows.reduce((s, r) => s + Number(r.total_packed_qty || 0), 0).toLocaleString("en-IN")} Nos
                                    </td>
                                    <td className="px-3 py-3 text-center tabular-nums text-amber-700">
                                        {displayRows.reduce((s, r) => s + Number(r.dispatched_qty || 0), 0).toLocaleString("en-IN")} Nos
                                    </td>
                                    <td className="px-3 py-3 text-center tabular-nums text-emerald-700">
                                        {displayRows.reduce((s, r) => s + Number(r.balance_qty || 0), 0).toLocaleString("en-IN")} Nos
                                    </td>
                                    <td className="px-3 py-3" />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </StickyScrollArea>
            </div>
                </>
            )}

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

            {/* View Stock History & Dispatches Dialog */}
            <Dialog open={Boolean(viewingRow)} onOpenChange={(val) => !val && setViewingRow(null)}>
                <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col">
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <span>
                                Stock History — {viewingRow ? (viewingRow.coupler_size || viewingRow.size_label || viewingRow.product_size) : ""}
                                {viewingRow && unit === "coupler" && viewingRow.product_category ? (
                                    <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                                        {viewingRow.product_category}
                                    </span>
                                ) : null}
                                {viewingRow && unit === "dcp" && viewingRow.batch_number ? (
                                    <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                                        Batch: {viewingRow.batch_number}
                                    </span>
                                ) : null}
                            </span>
                            {(fromDate || toDate) && (
                                <button
                                    type="button"
                                    onClick={() => setViewShowAllDates((v) => !v)}
                                    className="rounded-md border px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    {viewShowAllDates ? "Apply Page Date Filter" : `Filtered (${fromDate || "..."} to ${toDate || "..."}) — Show All`}
                                </button>
                            )}
                        </DialogTitle>
                    </DialogHeader>
                    {viewingRow && (() => {
                        const addedList = viewActivities.filter((a) => a.category === "added");
                        const dispList = viewActivities.filter((a) => a.category === "dispatched");
                        const shown = viewTab === "added" ? addedList : viewTab === "dispatched" ? dispList : viewActivities;
                        const totalAddedInLog = addedList.reduce((s, a) => s + Number(a.qtyChange || 0), 0);
                        const totalDispInLog = dispList.reduce((s, a) => s + Math.abs(Number(a.qtyChange || 0)), 0);
                        return (
                            <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-hidden text-xs">
                                {/* Item Summary Strip */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border bg-slate-50 p-2.5 text-center">
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Opening Stock</p>
                                        <p className="font-bold text-slate-900 tabular-nums">{Number(viewingRow.opening_qty || 0).toLocaleString("en-IN")} Nos</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Newly Packed</p>
                                        <p className="font-bold text-blue-700 tabular-nums">{Number(viewingRow.newly_packed_qty || 0).toLocaleString("en-IN")} Nos</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Total Packed</p>
                                        <p className="font-bold text-indigo-700 tabular-nums">{Number(viewingRow.total_packed_qty || 0).toLocaleString("en-IN")} Nos</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Dispatched</p>
                                        <p className="font-bold text-amber-700 tabular-nums">{Number(viewingRow.dispatched_qty || 0).toLocaleString("en-IN")} Nos</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Pending / Balance</p>
                                        <p className="font-bold text-emerald-700 tabular-nums">{Number(viewingRow.balance_qty || 0).toLocaleString("en-IN")} Nos</p>
                                    </div>
                                </div>

                                {/* Tabs + Log Totals */}
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                                    <div className="flex items-center gap-1.5">
                                        {[
                                            ["all", `All Activity (${viewActivities.length})`],
                                            ["added", `Stock Added & Updates (${addedList.length})`],
                                            ["dispatched", `Dispatches (${dispList.length})`],
                                        ].map(([key, label]) => (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => setViewTab(key)}
                                                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                                                    viewTab === key
                                                        ? "bg-slate-900 text-white"
                                                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                                        <span className="text-blue-700">Log Added: {totalAddedInLog >= 0 ? "+" : ""}{totalAddedInLog.toLocaleString("en-IN")} Nos</span>
                                        <span className="text-amber-700">Log Dispatched: -{totalDispInLog.toLocaleString("en-IN")} Nos</span>
                                    </div>
                                </div>

                                {/* Activity Table */}
                                <div className="overflow-y-auto rounded-lg border flex-1">
                                    <table className="w-full text-xs">
                                        <thead className="bg-slate-100 text-slate-700 uppercase tracking-wider sticky top-0 border-b">
                                            <tr>
                                                <th className="px-3 py-2 text-left">Date</th>
                                                <th className="px-3 py-2 text-left">Type</th>
                                                <th className="px-3 py-2 text-right">Qty</th>
                                                {unit === "coupler" && <th className="px-3 py-2 text-right">Balance After</th>}
                                                <th className="px-3 py-2 text-left">Details / Party / Remarks</th>
                                                <th className="px-3 py-2 text-left">By</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {viewLoading ? (
                                                <tr>
                                                    <td colSpan={unit === "coupler" ? 6 : 5} className="p-8 text-center text-slate-400">
                                                        Loading stock history...
                                                    </td>
                                                </tr>
                                            ) : shown.length ? (
                                                shown.map((act) => {
                                                    const badgeCls =
                                                        act.category === "dispatched"
                                                            ? "bg-amber-100 text-amber-800"
                                                            : act.typeLabel === "Opening Edit"
                                                            ? "bg-slate-200 text-slate-800"
                                                            : act.typeLabel === "Opening Stock"
                                                            ? "bg-emerald-100 text-emerald-800"
                                                            : "bg-blue-100 text-blue-800";
                                                    return (
                                                        <tr key={act.id} className="hover:bg-slate-50">
                                                            <td className="px-3 py-2 whitespace-nowrap tabular-nums text-slate-600">{act.date || "—"}</td>
                                                            <td className="px-3 py-2 whitespace-nowrap">
                                                                <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                                                                    {act.typeLabel}
                                                                </span>
                                                            </td>
                                                            <td className={`px-3 py-2 text-right whitespace-nowrap font-bold tabular-nums ${act.qtyChange >= 0 ? "text-emerald-700" : "text-amber-700"}`}>
                                                                {act.qtyChange >= 0 ? "+" : ""}{Number(act.qtyChange).toLocaleString("en-IN")} Nos
                                                            </td>
                                                            {unit === "coupler" && (
                                                                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums text-slate-700 font-semibold">
                                                                    {act.balanceAfter !== null && act.balanceAfter !== undefined
                                                                        ? `${Number(act.balanceAfter).toLocaleString("en-IN")} Nos`
                                                                        : "—"}
                                                                </td>
                                                            )}
                                                            <td className="px-3 py-2 text-slate-700">{act.details}</td>
                                                            <td className="px-3 py-2 whitespace-nowrap text-slate-500">{act.actor}</td>
                                                        </tr>
                                                    );
                                                })
                                            ) : (
                                                <tr>
                                                    <td colSpan={unit === "coupler" ? 6 : 5} className="p-8 text-center text-slate-400">
                                                        No stock updates or dispatches found for this item.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })()}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setViewingRow(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Dispatch Stock Dialog */}
            <Dialog open={Boolean(dispatchingRow)} onOpenChange={(val) => !val && setDispatchingRow(null)}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Truck className="h-4 w-4 text-amber-600" />
                            Dispatch — {dispatchingRow ? (dispatchingRow.coupler_size || dispatchingRow.size_label || dispatchingRow.product_size) : ""}
                        </DialogTitle>
                    </DialogHeader>
                    {dispatchingRow && (() => {
                        const avail = Number(dispatchingRow.balance_qty || 0);
                        const qtyNum = Number(dispatchForm.dispatch_qty || 0);
                        const rem = Math.max(0, avail - (Number.isFinite(qtyNum) ? qtyNum : 0));
                        return (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (!dispatchForm.customer_name.trim()) {
                                        toast.error("Customer name is required.");
                                        return;
                                    }
                                    if (!qtyNum || qtyNum <= 0) {
                                        toast.error("Dispatch quantity must be greater than 0.");
                                        return;
                                    }
                                    if (qtyNum > avail) {
                                        toast.error(`Cannot dispatch more than available balance (${avail} Nos).`);
                                        return;
                                    }
                                    if (unit === "coupler") {
                                        dispatchMut.mutate({
                                            ...dispatchForm,
                                            product_name: "Rebar Coupler",
                                            product_size_id: Number(dispatchingRow.product_size_id),
                                            dispatch_qty: qtyNum,
                                        });
                                    } else if (unit === "micropile") {
                                        dispatchMut.mutate({
                                            ...dispatchForm,
                                            product_name: "Micropile",
                                            pipe_diameter: dispatchingRow.pipe_diameter,
                                            pipe_length: dispatchingRow.pipe_length,
                                            dispatch_qty: qtyNum,
                                        });
                                    } else {
                                        dispatchMut.mutate({
                                            ...dispatchForm,
                                            product_name: "DCP Anchor",
                                            product_size: dispatchingRow.product_size,
                                            batch_number: dispatchingRow.batch_number || "",
                                            dispatch_qty: qtyNum,
                                        });
                                    }
                                }}
                                className="grid gap-3 text-xs"
                            >
                                <div className="grid grid-cols-2 gap-2 rounded-lg border bg-slate-50 p-2.5 text-center">
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Available Balance</p>
                                        <p className="font-bold text-emerald-700 tabular-nums">{avail.toLocaleString("en-IN")} Nos</p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase text-slate-500">Remaining After Dispatch</p>
                                        <p className={`font-bold tabular-nums ${qtyNum > avail ? "text-rose-600" : "text-slate-900"}`}>
                                            {qtyNum > avail ? "Exceeds stock" : `${rem.toLocaleString("en-IN")} Nos`}
                                        </p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <label className="space-y-1">
                                        <span className="font-semibold">Dispatch Date *</span>
                                        <input
                                            type="date"
                                            required
                                            value={dispatchForm.dispatch_date}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, dispatch_date: e.target.value }))}
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Dispatch Qty (Nos) *</span>
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            max={avail}
                                            value={dispatchForm.dispatch_qty}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, dispatch_qty: e.target.value }))}
                                            placeholder={`Max ${avail}`}
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Customer Name *</span>
                                        <input
                                            required
                                            value={dispatchForm.customer_name}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, customer_name: e.target.value }))}
                                            placeholder="Enter customer name"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Customer PO Number</span>
                                        <input
                                            value={dispatchForm.customer_po_number}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, customer_po_number: e.target.value }))}
                                            placeholder="Optional PO No"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Challan Number</span>
                                        <input
                                            value={dispatchForm.challan_number}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, challan_number: e.target.value }))}
                                            placeholder="Optional Challan No"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Vehicle Number</span>
                                        <input
                                            value={dispatchForm.vehicle_number}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, vehicle_number: e.target.value }))}
                                            placeholder="Optional Vehicle No"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="col-span-2 space-y-1">
                                        <span className="font-semibold">Transporter Name</span>
                                        <input
                                            value={dispatchForm.transporter_name}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, transporter_name: e.target.value }))}
                                            placeholder="Optional Transporter"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                    <label className="col-span-2 space-y-1">
                                        <span className="font-semibold">Remarks</span>
                                        <input
                                            value={dispatchForm.remarks}
                                            onChange={(e) => setDispatchForm((f) => ({ ...f, remarks: e.target.value }))}
                                            placeholder="Optional dispatch remarks"
                                            className="h-9 w-full rounded-md border px-2"
                                        />
                                    </label>
                                </div>
                                <DialogFooter className="pt-2">
                                    <Button type="button" variant="outline" onClick={() => setDispatchingRow(null)}>Cancel</Button>
                                    <Button type="submit" disabled={dispatchMut.isPending}>
                                        {dispatchMut.isPending ? "Dispatching..." : "Dispatch Material"}
                                    </Button>
                                </DialogFooter>
                            </form>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
