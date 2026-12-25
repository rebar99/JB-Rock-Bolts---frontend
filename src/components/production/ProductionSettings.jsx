import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdSize,
    fetchProdAuditLogs,
    fetchProdSettings,
    fetchProdSizes,
    fetchProdUserPermissions,
    updateProdSettings,
    updateProdSize,
    updateProdUserPermissions,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

const UNIT_META = {
    coupler: { sizeLabel: "Coupler Size", defaultProductName: "Rebar Coupler", defaultCategory: "Standard Coupler" },
    micropile: { sizeLabel: "Micropile Size", defaultProductName: "Micropile", defaultCategory: "Micropile" },
    dcp: { sizeLabel: "DCP Size", defaultProductName: "DCP Anchor", defaultCategory: "DCP Anchor" },
};

export default function ProductionSettings({ forcedTab = null, hideTabs = false, unit = "coupler" }) {
    const qc = useQueryClient();
    const { user } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);
    const meta = UNIT_META[unit] || UNIT_META.coupler;
    const [tab, setTab] = useState(forcedTab || "sizes");
    const activeTab = forcedTab || tab;
    const [sizeOpen, setSizeOpen] = useState(false);
    const [editId, setEditId] = useState(null);

    const [sizeForm, setSizeForm] = useState({
        unit,
        product_name: meta.defaultProductName,
        product_category: meta.defaultCategory,
        coupler_size: "",
        required_rod_diameter: "",
        cutting_length: "",
        drilling_specs: "",
        cnc_specs: "",
        punching_specs: "",
        description: "",
        is_active: true,
    });

    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", unit], queryFn: () => fetchProdSizes(false, unit) });
    const { data: settings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });

    const saveSizeMut = useMutation({
        mutationFn: (body) => (editId ? updateProdSize(editId, body) : createProdSize(body)),
        onSuccess: () => {
            toast.success("Product size saved.");
            qc.invalidateQueries({ queryKey: ["prod-sizes"] });
            setSizeOpen(false);
            setEditId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const saveSettingsMut = useMutation({
        mutationFn: updateProdSettings,
        onSuccess: () => {
            toast.success("Production settings saved.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const permMut = useMutation({
        mutationFn: ({ userId, body }) => updateProdUserPermissions(userId, body),
        onSuccess: () => {
            toast.success("Permissions updated.");
            qc.invalidateQueries({ queryKey: ["prod-user-perms"] });
        },
        onError: (e) => toast.error(e.message),
    });

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {!hideTabs ? (
                    <div className="flex gap-1.5 rounded-lg border bg-slate-100 p-1">
                        {[
                            ["sizes", "Product Sizes & Specs"],
                            ...(isSuperAdmin ? [["general", "Categories, Reasons & Rules"]] : []),
                        ].map(([k, lbl]) => (
                            <button
                                key={k}
                                type="button"
                                onClick={() => setTab(k)}
                                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${activeTab === k ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                            >
                                {lbl}
                            </button>
                        ))}
                    </div>
                ) : <div />}
                {activeTab === "sizes" && (
                    <Button
                        size="sm"
                        onClick={() => {
                            setEditId(null);
                            setSizeForm({
                                unit,
                                product_name: meta.defaultProductName,
                                product_category: meta.defaultCategory,
                                coupler_size: "",
                                required_rod_diameter: "",
                                cutting_length: "",
                                drilling_specs: "",
                                cnc_specs: "",
                                punching_specs: "",
                                description: "",
                                is_active: true,
                            });
                            setSizeOpen(true);
                        }}
                    >
                        <Plus className="mr-1.5 h-4 w-4" /> Add Product Size
                    </Button>
                )}
            </div>

            {activeTab === "sizes" && (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">{meta.sizeLabel}</th>
                                    <th className="px-3 py-2.5 text-left">Product / Category</th>
                                    <th className="px-3 py-2.5 text-left">Rod Dia</th>
                                    <th className="px-3 py-2.5 text-left">Cutting Length</th>
                                    <th className="px-3 py-2.5 text-left">Drilling / CNC / Punching Specs</th>
                                    <th className="px-3 py-2.5 text-center">Status</th>
                                    <th className="px-3 py-2.5 text-center">Edit</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {sizes.length ? sizes.map((s) => (
                                    <tr key={s.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 font-bold text-slate-900">{s.coupler_size}</td>
                                        <td className="px-3 py-2.5">{s.product_name} ({s.product_category})</td>
                                        <td className="px-3 py-2.5">{s.required_rod_diameter || "—"}</td>
                                        <td className="px-3 py-2.5">{s.cutting_length || "—"}</td>
                                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                                            Drill: {s.drilling_specs || "—"} | CNC: {s.cnc_specs || "—"} | Punch: {s.punching_specs || "—"}
                                        </td>
                                        <td className="px-3 py-2.5 text-center">{s.is_active ? "Active" : "Inactive"}</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => {
                                                    setEditId(s.id);
                                                    setSizeForm({
                                                        unit: s.unit || unit,
                                                        product_name: s.product_name,
                                                        product_category: s.product_category,
                                                        coupler_size: s.coupler_size,
                                                        required_rod_diameter: s.required_rod_diameter || "",
                                                        cutting_length: s.cutting_length || "",
                                                        drilling_specs: s.drilling_specs || "",
                                                        cnc_specs: s.cnc_specs || "",
                                                        punching_specs: s.punching_specs || "",
                                                        description: s.description || "",
                                                        is_active: s.is_active,
                                                    });
                                                    setSizeOpen(true);
                                                }}
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                            </Button>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={7} className="p-8 text-center text-slate-400">No product sizes configured yet. Add sizes like 20 mm, 25 mm, 32 mm, 40 mm, 50 mm.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {activeTab === "general" && (
                <div className="grid gap-4 md:grid-cols-2">
                    {[
                        ["product_categories", "Product Categories (comma-separated)"],
                        ["machine_categories", "Machine Categories (comma-separated)"],
                        ["rejection_reasons", "Rejection Reasons (comma-separated)"],
                        ["packing_types", "Packing Types (comma-separated)"],
                    ].map(([key, label]) => (
                        <div key={key} className="rounded-xl border bg-white p-4 shadow-sm space-y-2">
                            <p className="text-xs font-bold text-slate-900">{label}</p>
                            <textarea
                                rows={3}
                                defaultValue={(settings[key] || []).join(", ")}
                                onBlur={(e) => {
                                    const arr = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
                                    saveSettingsMut.mutate({ [key]: arr });
                                }}
                                className="w-full rounded-md border p-2 text-xs"
                            />
                        </div>
                    ))}
                </div>
            )}

            {tab === "permissions" && isSuperAdmin && (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">User</th>
                                    <th className="px-3 py-2.5 text-left">Production Role</th>
                                    <th className="px-2 py-2.5 text-center">Machines</th>
                                    <th className="px-2 py-2.5 text-center">Plans</th>
                                    <th className="px-2 py-2.5 text-center">Entry</th>
                                    <th className="px-2 py-2.5 text-center">QC</th>
                                    <th className="px-2 py-2.5 text-center">Packing</th>
                                    <th className="px-2 py-2.5 text-center">Approve</th>
                                    <th className="px-2 py-2.5 text-center">Correct</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {userPerms.map((u) => (
                                    <tr key={u.user_id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2 font-semibold">{u.name} <span className="text-slate-400">({u.email})</span></td>
                                        <td className="px-3 py-2">
                                            <select
                                                disabled={u.is_super_admin}
                                                value={u.prod_role}
                                                onChange={(e) => permMut.mutate({ userId: u.user_id, body: { ...u, prod_role: e.target.value } })}
                                                className="h-7 rounded border px-1.5 bg-white text-[11px]"
                                            >
                                                <option value="admin">Admin</option>
                                                <option value="production_manager">Production Manager</option>
                                                <option value="machine_operator">Machine Operator</option>
                                                <option value="quality_inspector">Quality Inspector</option>
                                                <option value="packing_operator">Packing Operator</option>
                                            </select>
                                        </td>
                                        {["can_manage_machines", "can_create_plan", "can_enter_production", "can_quality_inspect", "can_packing", "can_approve_entries", "can_correct_entries"].map((pk) => (
                                            <td key={pk} className="px-2 py-2 text-center">
                                                <input
                                                    type="checkbox"
                                                    disabled={u.is_super_admin}
                                                    checked={Boolean(u[pk])}
                                                    onChange={(e) => permMut.mutate({ userId: u.user_id, body: { ...u, [pk]: e.target.checked } })}
                                                />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "audit" && (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Time</th>
                                    <th className="px-3 py-2.5 text-left">Entity</th>
                                    <th className="px-3 py-2.5 text-left">Action</th>
                                    <th className="px-3 py-2.5 text-left">Performed By</th>
                                    <th className="px-3 py-2.5 text-left">Reason / Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {auditLogs.map((a) => (
                                    <tr key={a.id}>
                                        <td className="px-3 py-2 whitespace-nowrap">{a.performed_at}</td>
                                        <td className="px-3 py-2">{a.entity_type} #{a.entity_id}</td>
                                        <td className="px-3 py-2 font-bold">{a.action}</td>
                                        <td className="px-3 py-2">{a.performed_by}</td>
                                        <td className="px-3 py-2 text-slate-600">{a.reason || a.new_values_json?.slice(0, 120)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <Dialog open={sizeOpen} onOpenChange={setSizeOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>{editId ? "Edit Product Size" : "Add Product Size"}</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">{meta.sizeLabel} *</span>
                            <input value={sizeForm.coupler_size} onChange={(e) => setSizeForm((f) => ({ ...f, coupler_size: e.target.value }))} placeholder="e.g. 25 mm" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Product Name *</span>
                            <input value={sizeForm.product_name} onChange={(e) => setSizeForm((f) => ({ ...f, product_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Product Category</span>
                            {unit === "coupler" ? (
                                <select value={sizeForm.product_category} onChange={(e) => setSizeForm((f) => ({ ...f, product_category: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    {["Standard Coupler", "Non Standard Coupler"].map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                            ) : (
                                <input value={sizeForm.product_category} onChange={(e) => setSizeForm((f) => ({ ...f, product_category: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            )}
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Required Rod Diameter</span>
                            <input value={sizeForm.required_rod_diameter} onChange={(e) => setSizeForm((f) => ({ ...f, required_rod_diameter: e.target.value }))} placeholder="e.g. 38 mm" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Cutting Length</span>
                            <input value={sizeForm.cutting_length} onChange={(e) => setSizeForm((f) => ({ ...f, cutting_length: e.target.value }))} placeholder="e.g. 60 mm" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Drilling Specs</span>
                            <input value={sizeForm.drilling_specs} onChange={(e) => setSizeForm((f) => ({ ...f, drilling_specs: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">CNC Specs</span>
                            <input value={sizeForm.cnc_specs} onChange={(e) => setSizeForm((f) => ({ ...f, cnc_specs: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Punching Specs</span>
                            <input value={sizeForm.punching_specs} onChange={(e) => setSizeForm((f) => ({ ...f, punching_specs: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSizeOpen(false)}>Cancel</Button>
                        <Button disabled={saveSizeMut.isPending} onClick={() => saveSizeMut.mutate(sizeForm)}>Save Size</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
