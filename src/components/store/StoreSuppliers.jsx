import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote, Building2, Eye, FileText, Package, Search, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchStoreVendors, fetchItemMasterList } from "@/lib/api";
import StoreVendorManageDialog from "@/components/store/StoreVendorManageDialog";

const money = value => `₹${Math.round(Number(value || 0)).toLocaleString("en-IN")}`;
const date = value => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
function Stat({ title, value, icon: Icon, color, detail }) { return <div className="rounded-xl border bg-white p-5 shadow-card"><div className="flex items-center gap-3"><div className={`grid h-11 w-11 place-items-center rounded-xl ${color}`}><Icon className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p><p className="mt-0.5 text-2xl font-bold">{value}</p><p className="mt-0.5 text-xs text-muted-foreground">{detail}</p></div></div></div>; }

export default function StoreSuppliers({ orders = [], inventory = [] }) {
    const [search, setSearch] = useState(""); const [selected, setSelected] = useState(null); const [selectedGroup, setSelectedGroup] = useState(null);
    const [vendorDialogOpen, setVendorDialogOpen] = useState(false);
    const [cashVendorDialogOpen, setCashVendorDialogOpen] = useState(false);
    const [sourceFilter, setSourceFilter] = useState("all"); // "all" | "approved" | "cash" | "inventory"

    const { data: dbVendors = [] } = useQuery({
        queryKey: ["store-vendors"],
        queryFn: fetchStoreVendors,
    });
    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
    });

    // ── Official group names from Item Master (17 groups) ──────────────────────
    // Always use Item Master as source of truth — NOT inventory.name
    // (inventory.name may be swapped on live DB)
    const cleanStr = s => (s || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

    const officialGroupNames = useMemo(() => {
        const names = (itemMasterList || []).map(g => (g.name || "").trim()).filter(Boolean);
        // Sort longest first so prefix matching picks the most specific group
        return names.sort((a, b) => b.length - a.length);
    }, [itemMasterList]);

    // size → { group, item } map from Item Master
    const sizeToGroupMap = useMemo(() => {
        const m = new Map();
        (itemMasterList || []).forEach(g => {
            if (g.name && Array.isArray(g.sizes)) {
                g.sizes.forEach(s => {
                    const sName = (s.size || s || "").trim();
                    if (sName) m.set(cleanStr(sName), { group: g.name.trim(), item: sName });
                });
            }
        });
        return m;
    }, [itemMasterList]);

    // Prefix map: cleanPrefix → { group, item } — handles "Cpc Cap" → "Cpc Cap 16 mm"
    const prefixMap = useMemo(() => {
        const pm = new Map();
        (itemMasterList || []).forEach(g => {
            if (g.name && Array.isArray(g.sizes)) {
                g.sizes.forEach(s => {
                    const sName = (s.size || s || "").trim();
                    const sClean = cleanStr(sName);
                    if (sClean.length >= 4) {
                        for (let len = 4; len <= sClean.length; len++) {
                            const prefix = sClean.slice(0, len);
                            if (!pm.has(prefix)) pm.set(prefix, { group: g.name.trim(), item: sName });
                        }
                    }
                });
            }
        });
        return pm;
    }, [itemMasterList]);

    // Resolve a raw PO item_description like "Packing Materials Cpc Cap 16 mm"
    // or just "Cpc Cap 16 mm" into { group, item }
    const splitGroup = raw => {
        const value = String(raw || "").trim();
        const valueLower = value.toLowerCase();

        // 1. Check if value starts with an official group name (longest first)
        const byPrefix = officialGroupNames.find(name =>
            valueLower === name.toLowerCase() ||
            valueLower.startsWith((name + " ").toLowerCase())
        );
        if (byPrefix) {
            return {
                group: byPrefix,
                item: value.slice(byPrefix.length).trim() || "General"
            };
        }

        // 2. Exact size match in Item Master
        const exactMatch = sizeToGroupMap.get(cleanStr(value));
        if (exactMatch) return { group: exactMatch.group, item: exactMatch.item };

        // 3. Prefix match — handles "Cpc Cap" (without size suffix)
        const prefixMatch = prefixMap.get(cleanStr(value));
        if (prefixMatch) return { group: prefixMatch.group, item: prefixMatch.item };

        // 4. Fallback
        return { group: value || "Unclassified", item: "General" };
    };

    const suppliers = useMemo(() => {
        const map = new Map();
        const ensure = name => { const key = name?.trim(); if (!key) return null; if (!map.has(key.toLowerCase())) map.set(key.toLowerCase(), { name: key, orders: [], groups: new Map(), value: 0, contact: "", gst: "", address: "", lastDate: null, isApproved: false, isCashPurchase: false, hasInventory: false }); return map.get(key.toLowerCase()); };
        const addMaterial = (vendor, raw, detail = {}) => { const { group, item } = splitGroup(raw); if (!vendor.groups.has(group)) vendor.groups.set(group, new Map()); const items = vendor.groups.get(group); if (!items.has(item)) items.set(item, []); items.get(item).push(detail); };
        dbVendors.forEach(v => {
            const vendor = ensure(v.vendor_name);
            if (vendor) {
                vendor.contact ||= v.contact || "";
                vendor.gst ||= v.vendor_gst || "";
                vendor.address ||= v.address || "";
                if ((v.vendor_type || "approved") === "cash_purchase") vendor.isCashPurchase = true;
                else vendor.isApproved = true;
                const rawSupplied = Array.isArray(v.items_supplied)
                    ? v.items_supplied
                    : (typeof v.items_supplied === "string"
                        ? (() => { try { const parsed = JSON.parse(v.items_supplied); return Array.isArray(parsed) ? parsed : []; } catch { return v.items_supplied.split(",").map(s => s.trim()).filter(Boolean); } })()
                        : []);
                rawSupplied.forEach(itemName => {
                    if (itemName && String(itemName).trim()) {
                        addMaterial(vendor, String(itemName).trim(), { source: "Vendor Master" });
                    }
                });
            }
        });
        inventory.forEach(item => { const v = ensure(item.vendor_name); if (v) v.hasInventory = true; });
        orders.forEach(order => { const vendor = map.get(String(order.supplier || "").trim().toLowerCase()); if (!vendor) return; vendor.orders.push(order); vendor.value += Number(order.grand_total || order.subtotal || 0); vendor.contact ||= order.vendor_contact || ""; vendor.gst ||= order.vendor_gst || ""; vendor.address ||= order.vendor_address || ""; (order.items || []).forEach(item => addMaterial(vendor, item.item_description, { po_number: order.order_number, company: order.company, po_date: order.po_date || order.created_at, quantity: item.quantity, uom: item.uom, unit_rate: item.unit_rate, amount: item.amount, status: order.status })); const d = order.po_date || order.created_at; if (d && (!vendor.lastDate || new Date(d) > new Date(vendor.lastDate))) vendor.lastDate = d; });
        inventory.forEach(item => { const vendor = ensure(item.vendor_name); if (!vendor) return; const children = item.stock_items || []; if (children.length) children.forEach(stock => addMaterial(vendor, `${item.name} ${stock.name}`, { quantity: stock.available_quantity, uom: stock.uom, unit_rate: stock.rate, amount: Number(stock.available_quantity || 0) * Number(stock.rate || 0), issued_quantity: Number(stock.issued_quantity || 0) || (children.length === 1 ? Number(item.issued_quantity || 0) : 0), source: "Inventory" })); else addMaterial(vendor, `${item.name} ${item.stock_item || ""}`.trim(), { quantity: item.quantity, uom: item.uom, unit_rate: item.rate, amount: Number(item.quantity || 0) * Number(item.rate || 0), issued_quantity: item.issued_quantity, source: "Inventory" }); if (item.receipt_date && (!vendor.lastDate || new Date(item.receipt_date) > new Date(vendor.lastDate))) vendor.lastDate = item.receipt_date; });
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    }, [orders, inventory, dbVendors, splitGroup]);
    const sourceCounts = useMemo(() => ({
        all: suppliers.length,
        approved: suppliers.filter(v => v.isApproved).length,
        cash: suppliers.filter(v => v.isCashPurchase).length,
        inventory: suppliers.filter(v => !v.isApproved && !v.isCashPurchase && v.hasInventory).length,
    }), [suppliers]);
    const rows = suppliers
        .filter(v => {
            if (sourceFilter === "approved") return v.isApproved;
            if (sourceFilter === "cash") return v.isCashPurchase;
            if (sourceFilter === "inventory") return !v.isApproved && !v.isCashPurchase && v.hasInventory;
            return true;
        })
        .filter(x => `${x.name} ${x.gst} ${x.contact} ${[...x.groups.keys()].join(" ")}`.toLowerCase().includes(search.toLowerCase()));
    const totalValue = suppliers.reduce((sum, vendor) => sum + vendor.value, 0); const materialCount = new Set(suppliers.flatMap(x => [...x.groups.keys()])).size;
    const groupRows = (selectedGroup?.items || []).map(([item, details]) => { const po = details.filter(detail => detail.po_number); const inventory = details.filter(detail => detail.source === "Inventory"); const firstPO = po[0]; return { item, po_number: po.map(detail => detail.po_number).filter((value, index, list) => list.indexOf(value) === index).join(", "), company: firstPO?.company, po_date: firstPO?.po_date, ordered_quantity: po.reduce((sum, detail) => sum + Number(detail.quantity || 0), 0), inventory_quantity: inventory.reduce((sum, detail) => sum + Number(detail.quantity || 0), 0), issued_quantity: inventory.reduce((sum, detail) => sum + Number(detail.issued_quantity || 0), 0), uom: firstPO?.uom || inventory[0]?.uom, rate: firstPO?.unit_rate ?? inventory[0]?.unit_rate, amount: firstPO?.amount ?? inventory[0]?.amount, status: firstPO?.status }; });
    // Use the same splitGroup (Item Master based) for the PO details dialog
    const splitSelectedItem = raw => splitGroup(raw);
    const inventoryTotalsFor = (group, item) => (selected?.groups.get(group)?.get(item) || []).filter(detail => detail.source === "Inventory").reduce((total, detail) => ({ available: total.available + Number(detail.quantity || 0), issued: total.issued + Number(detail.issued_quantity || 0) }), { available: 0, issued: 0 });
    return <main className="min-h-[calc(100vh-4rem)] w-full bg-white px-4 py-7 sm:px-6 lg:px-8"><div className="w-full"><div className="relative text-center"><h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">List Approved Vendor</h1><p className="mt-2 text-sm text-muted-foreground">Vendor directory shows approved vendors linked to current inventory. Removing a vendor's last inventory material removes it here too.</p><div className="mt-6 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setCashVendorDialogOpen(true)} className="border-violet-200 hover:bg-violet-50 text-violet-800"><Banknote className="mr-2 h-4 w-4 text-violet-600" />Cash Purchase Vendor</Button><Button variant="outline" onClick={() => setVendorDialogOpen(true)} className="border-cyan-200 hover:bg-cyan-50 text-cyan-800"><Building2 className="mr-2 h-4 w-4 text-cyan-600" />Add Vendor Details</Button></div></div><div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat title="Active Vendors" value={suppliers.length} icon={Truck} color="bg-primary/10 text-primary" detail="Vendors with transaction history" /><Stat title="Purchase Orders" value={orders.length} icon={FileText} color="bg-cyan-50 text-cyan-700" detail="Across all vendors" /><Stat title="Payment Value with GST" value={money(totalValue)} icon={Building2} color="bg-emerald-50 text-emerald-700" detail="Recorded PO value" /><Stat title="Groups Supplied" value={materialCount} icon={Package} color="bg-violet-50 text-violet-700" detail="Unique group masters" /></div><section className="mt-5 rounded-xl border bg-white p-4 shadow-card space-y-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search vendor, GST, contact or group..." className="h-10 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/20" /></div><div className="flex flex-wrap items-center gap-2">{[{ key: "all", label: "All Vendors", count: sourceCounts.all, activeCls: "bg-slate-900 text-white border-slate-900", idleCls: "bg-white text-slate-700 border-slate-200 hover:bg-slate-50" }, { key: "approved", label: "Approved Vendors", count: sourceCounts.approved, activeCls: "bg-cyan-700 text-white border-cyan-700", idleCls: "bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100" }, { key: "cash", label: "Cash Purchase Vendors", count: sourceCounts.cash, activeCls: "bg-violet-600 text-white border-violet-600", idleCls: "bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100" }, { key: "inventory", label: "From Inventory", count: sourceCounts.inventory, activeCls: "bg-amber-600 text-white border-amber-600", idleCls: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100" }].map(pill => <button key={pill.key} type="button" onClick={() => setSourceFilter(pill.key)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${sourceFilter === pill.key ? pill.activeCls : pill.idleCls}`}><span>{pill.label}</span><span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${sourceFilter === pill.key ? "bg-white/20 text-white" : "bg-black/5"}`}>{pill.count}</span></button>)}</div></section><section className="mt-5 overflow-hidden rounded-xl border bg-white shadow-card"><div className="border-b p-5"><h2 className="font-bold">List Approved Vendor</h2><p className="mt-1 text-xs text-muted-foreground">Click a group name to view every item supplied in that group.</p></div><div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)]"><table className="w-full min-w-[1050px] text-sm"><thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]"><tr>{["S.No.", "Vendors Name", "Contact / GST", "Groups Name", "Purchase Orders", "Payment Value with GST", "Last Activity", "Actions"].map((x, i) => <th key={x} className={`sticky top-0 z-20 border-b bg-slate-50 px-4 py-3${i === 0 ? " w-16 text-center" : ""}`}>{x}</th>)}</tr></thead><tbody>{rows.length ? rows.map((vendor, idx) => <tr key={vendor.name} className="border-b hover:bg-slate-50"><td className="px-4 py-4 font-medium text-center w-16">{idx + 1}</td><td className="px-4 py-4"><div className="flex flex-wrap items-center gap-1.5"><p className="font-semibold">{vendor.name}</p>{vendor.isCashPurchase && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">Cash Purchase</span>}{!vendor.isApproved && !vendor.isCashPurchase && vendor.hasInventory && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Inventory</span>}</div><p className="mt-1 text-xs text-muted-foreground">{vendor.address || "Address not added"}</p></td><td className="px-4 py-4"><p>{vendor.contact || "Contact not added"}</p><p className="mt-1 text-xs text-muted-foreground">{vendor.gst || "GST not added"}</p></td><td className="px-4 py-4"><div className="flex max-w-[260px] flex-wrap gap-1.5">{[...vendor.groups.entries()].map(([group, items]) => <button type="button" key={group} onClick={() => setSelectedGroup({ vendor: vendor.name, group, items: [...items.entries()] })} className="rounded bg-violet-50 px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-100">{group}</button>)}</div><p className="mt-1 text-xs text-muted-foreground">{vendor.groups.size} group{vendor.groups.size === 1 ? "" : "s"}</p></td><td className="px-4 py-4 font-semibold">{vendor.orders.length}</td><td className="px-4 py-4 font-semibold">{money(vendor.value)}</td><td className="px-4 py-4">{date(vendor.lastDate)}</td><td className="px-4 py-3"><Button variant="outline" size="sm" onClick={() => setSelected(vendor)}><Eye className="mr-1.5 h-3.5 w-3.5" />View</Button></td></tr>) : <tr><td colSpan="8" className="p-12 text-center text-muted-foreground"><Truck className="mx-auto mb-3 h-8 w-8 text-slate-300" />No supplier activity found yet. Supplier details will appear automatically after a material receipt or Purchase Order.</td></tr>}</tbody></table></div></section></div><Dialog open={!!selectedGroup} onOpenChange={open => !open && setSelectedGroup(null)}><DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto"><DialogHeader><DialogTitle>{selectedGroup?.group}</DialogTitle><DialogDescription>Vendor: {selectedGroup?.vendor} · each item is shown once with PO and current inventory quantities.</DialogDescription></DialogHeader><div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50 text-left"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">PO #</th><th className="px-4 py-3">PO Date</th><th className="px-4 py-3 text-right">PO Qty</th><th className="px-4 py-3 text-right">Available Qty</th><th className="px-4 py-3 text-right">Issue Qty</th><th className="px-4 py-3">UOM</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{groupRows.map(row => <tr key={row.item} className="border-t"><td className="px-4 py-3 font-medium">{row.item}</td><td className="px-4 py-3"><div className="flex flex-col gap-1 items-start"><span className="font-semibold text-cyan-800">{row.po_number || "—"}</span>{row.company && <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide border ${row.company.toLowerCase().includes("jbec") ? "bg-red-50 text-red-700 border-red-200" : "bg-blue-50 text-blue-700 border-blue-200"}`} title={row.company}>{row.company.toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar"}</span>}</div></td><td className="px-4 py-3">{date(row.po_date)}</td><td className="px-4 py-3 text-right">{row.ordered_quantity || "—"}</td><td className="px-4 py-3 text-right">{row.inventory_quantity}</td><td className="px-4 py-3 text-right">{row.issued_quantity}</td><td className="px-4 py-3">{row.uom || "—"}</td><td className="px-4 py-3 text-right">{row.rate === undefined ? "—" : money(row.rate)}</td><td className="px-4 py-3">{row.status || "—"}</td></tr>)}</tbody></table></div></DialogContent></Dialog><Dialog open={!!selected} onOpenChange={open => !open && setSelected(null)}><DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto"><DialogHeader><DialogTitle>{selected?.name}</DialogTitle><DialogDescription>Vendor purchase and group history</DialogDescription></DialogHeader>{selected && <div className="space-y-5"><div className="grid gap-4 rounded-xl border bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3"><div><p className="text-xs text-muted-foreground">Contact</p><p className="mt-1 font-medium">{selected.contact || "—"}</p></div><div><p className="text-xs text-muted-foreground">Vendor GST No.</p><p className="mt-1 font-medium">{selected.gst || "—"}</p></div><div><p className="text-xs text-muted-foreground">Payment Value with GST</p><p className="mt-1 font-bold">{money(selected.value)}</p></div><div className="sm:col-span-2 lg:col-span-3"><p className="text-xs text-muted-foreground">Address</p><p className="mt-1">{selected.address || "—"}</p></div></div><div className="overflow-auto rounded-lg border"><table className="w-full min-w-[650px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">PO #</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Group Name</th><th className="px-4 py-3">Item Name</th><th className="px-4 py-3 text-right">PO Qty</th><th className="px-4 py-3 text-right">Available Qty</th><th className="px-4 py-3 text-right">Issue Qty</th><th className="px-4 py-3">UOM</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{selected.orders.length ? selected.orders.flatMap(order => (order.items || []).map((line, index) => { const parts = splitSelectedItem(line.item_description); return <tr key={`${order.id}-${index}`} className="border-t"><td className="px-4 py-3 font-medium"><div className="flex flex-col gap-1 items-start"><span className="font-semibold text-cyan-800">{order.order_number}</span>{order.company && <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide border ${order.company.toLowerCase().includes("jbec") ? "bg-red-50 text-red-700 border-red-200" : "bg-blue-50 text-blue-700 border-blue-200"}`} title={order.company}>{order.company.toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar"}</span>}</div></td><td className="px-4 py-3">{date(order.po_date || order.created_at)}</td><td className="px-4 py-3">{parts.group}</td><td className="px-4 py-3">{parts.item}</td><td className="px-4 py-3 text-right">{line.quantity}</td><td className="px-4 py-3 text-right">{inventoryTotalsFor(parts.group, parts.item).available}</td><td className="px-4 py-3 text-right">{inventoryTotalsFor(parts.group, parts.item).issued}</td><td className="px-4 py-3">{line.uom || "—"}</td><td className="px-4 py-3 text-right">{money(line.unit_rate)}</td><td className="px-4 py-3">{order.status}</td></tr>; })) : <tr><td colSpan="10" className="p-6 text-center text-muted-foreground">No Purchase Orders recorded for this supplier.</td></tr>}</tbody></table></div></div>}<DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Close</Button></DialogFooter></DialogContent></Dialog><StoreVendorManageDialog open={vendorDialogOpen} onOpenChange={setVendorDialogOpen} vendorType="approved" /><StoreVendorManageDialog open={cashVendorDialogOpen} onOpenChange={setCashVendorDialogOpen} vendorType="cash_purchase" /></main>;
}
