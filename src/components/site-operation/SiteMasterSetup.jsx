import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { siteApi } from "@/lib/siteOperationApi";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/format";

export default function SiteMasterSetup() {
    const qc = useQueryClient();

    const { data: projects = [] } = useQuery({ queryKey: ["so-projects"], queryFn: () => siteApi.getProjects() });
    const { data: stations = [] } = useQuery({ queryKey: ["so-stations"], queryFn: () => siteApi.getStations() });
    const { data: equipment = [] } = useQuery({ queryKey: ["so-equipment"], queryFn: () => siteApi.getEquipment() });
    const { data: users = [] } = useQuery({ queryKey: ["so-users"], queryFn: siteApi.getSiteUsers });
    const { data: assignments = [] } = useQuery({ queryKey: ["so-assignments"], queryFn: siteApi.getUserAssignments });
    const { data: auditLogs = [] } = useQuery({ queryKey: ["so-audit"], queryFn: siteApi.getAuditLogs });

    // Station Modal
    const [stModal, setStModal] = useState(false);
    const [editingSt, setEditingSt] = useState(null);
    const [stForm, setStForm] = useState({ project_id: "", name: "", code: "", location: "", status: "Active" });

    const saveStMut = useMutation({
        mutationFn: (p) => (editingSt ? siteApi.updateStation(editingSt.id, p) : siteApi.createStation(p)),
        onSuccess: () => {
            toast.success("Station saved.");
            setStModal(false);
            qc.invalidateQueries({ queryKey: ["so-stations"] });
            qc.invalidateQueries({ queryKey: ["so-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const delStMut = useMutation({
        mutationFn: (id) => siteApi.deleteStation(id),
        onSuccess: () => {
            toast.success("Station deleted.");
            qc.invalidateQueries({ queryKey: ["so-stations"] });
        },
        onError: (e) => toast.error(e.message),
    });

    // Equipment Modal
    const [eqModal, setEqModal] = useState(false);
    const [editingEq, setEditingEq] = useState(null);
    const [eqForm, setEqForm] = useState({ project_id: "", station_id: "", name: "", code: "", equipment_type: "", status: "Active" });

    const saveEqMut = useMutation({
        mutationFn: (p) => (editingEq ? siteApi.updateEquipment(editingEq.id, p) : siteApi.createEquipment(p)),
        onSuccess: () => {
            toast.success("Equipment saved.");
            setEqModal(false);
            qc.invalidateQueries({ queryKey: ["so-equipment"] });
            qc.invalidateQueries({ queryKey: ["so-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const delEqMut = useMutation({
        mutationFn: (id) => siteApi.deleteEquipment(id),
        onSuccess: () => {
            toast.success("Equipment deleted.");
            qc.invalidateQueries({ queryKey: ["so-equipment"] });
        },
        onError: (e) => toast.error(e.message),
    });

    // Assignment Modal
    const [asgForm, setAsgForm] = useState({ user_id: "", project_id: "", station_id: "", can_edit_dpr: true, can_delete: false });
    const saveAsgMut = useMutation({
        mutationFn: (p) => siteApi.createUserAssignment(p),
        onSuccess: () => {
            toast.success("User project/station access assigned.");
            qc.invalidateQueries({ queryKey: ["so-assignments"] });
        },
        onError: (e) => toast.error(e.message),
    });
    const delAsgMut = useMutation({
        mutationFn: (id) => siteApi.deleteUserAssignment(id),
        onSuccess: () => {
            toast.success("Assignment removed.");
            qc.invalidateQueries({ queryKey: ["so-assignments"] });
        },
    });

    return (
        <div className="space-y-5">
            <Tabs defaultValue="stations">
                <TabsList>
                    <TabsTrigger value="stations">Stations ({stations.length})</TabsTrigger>
                    <TabsTrigger value="equipment">Equipment ({equipment.length})</TabsTrigger>
                    <TabsTrigger value="access">User Project/Station Access ({assignments.length})</TabsTrigger>
                    <TabsTrigger value="audit">Audit Logs</TabsTrigger>
                </TabsList>

                {/* Stations */}
                <TabsContent value="stations" className="mt-4 space-y-3">
                    <div className="flex justify-end">
                        <Button
                            size="sm"
                            className="bg-teal-600 hover:bg-teal-700 text-white"
                            onClick={() => {
                                setEditingSt(null);
                                setStForm({ project_id: "", name: "", code: "", location: "", status: "Active" });
                                setStModal(true);
                            }}
                        >
                            <Plus className="h-4 w-4 mr-1.5" /> Add Station
                        </Button>
                    </div>
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Station Name</th>
                                        <th className="p-3 text-left">Code</th>
                                        <th className="p-3 text-left">Project (Client)</th>
                                        <th className="p-3 text-left">Location</th>
                                        <th className="p-3 text-center">Status</th>
                                        <th className="p-3 text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stations.map((s) => (
                                        <tr key={s.id} className="border-b">
                                            <td className="p-3 font-medium">{s.name}</td>
                                            <td className="p-3">{s.code || "-"}</td>
                                            <td className="p-3">{s.project_name} <span className="text-xs text-muted-foreground">({s.client_name})</span></td>
                                            <td className="p-3">{s.location || "-"}</td>
                                            <td className="p-3 text-center"><Badge variant={s.status === "Active" ? "default" : "secondary"}>{s.status}</Badge></td>
                                            <td className="p-3 text-center whitespace-nowrap">
                                                <Button size="icon" variant="ghost" onClick={() => {
                                                    setEditingSt(s);
                                                    setStForm({ project_id: String(s.project_id), name: s.name, code: s.code || "", location: s.location || "", status: s.status });
                                                    setStModal(true);
                                                }}><Pencil className="h-4 w-4 text-blue-600" /></Button>
                                                <Button size="icon" variant="ghost" onClick={() => window.confirm(`Delete station ${s.name}?`) && delStMut.mutate(s.id)}>
                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Equipment */}
                <TabsContent value="equipment" className="mt-4 space-y-3">
                    <div className="flex justify-end">
                        <Button
                            size="sm"
                            className="bg-teal-600 hover:bg-teal-700 text-white"
                            onClick={() => {
                                setEditingEq(null);
                                setEqForm({ project_id: "", station_id: "", name: "", code: "", equipment_type: "", status: "Active" });
                                setEqModal(true);
                            }}
                        >
                            <Plus className="h-4 w-4 mr-1.5" /> Add Equipment
                        </Button>
                    </div>
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Equipment Name</th>
                                        <th className="p-3 text-left">Code</th>
                                        <th className="p-3 text-left">Type</th>
                                        <th className="p-3 text-left">Project / Station</th>
                                        <th className="p-3 text-center">Status</th>
                                        <th className="p-3 text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {equipment.map((e) => (
                                        <tr key={e.id} className="border-b">
                                            <td className="p-3 font-medium">{e.name}</td>
                                            <td className="p-3">{e.code || "-"}</td>
                                            <td className="p-3">{e.equipment_type || "-"}</td>
                                            <td className="p-3 text-xs">{e.project_name} / {e.station_name}</td>
                                            <td className="p-3 text-center"><Badge variant={e.status === "Active" ? "default" : "secondary"}>{e.status}</Badge></td>
                                            <td className="p-3 text-center whitespace-nowrap">
                                                <Button size="icon" variant="ghost" onClick={() => {
                                                    setEditingEq(e);
                                                    setEqForm({
                                                        project_id: e.project_id ? String(e.project_id) : "",
                                                        station_id: e.station_id ? String(e.station_id) : "",
                                                        name: e.name, code: e.code || "", equipment_type: e.equipment_type || "", status: e.status,
                                                    });
                                                    setEqModal(true);
                                                }}><Pencil className="h-4 w-4 text-blue-600" /></Button>
                                                <Button size="icon" variant="ghost" onClick={() => window.confirm(`Delete equipment ${e.name}?`) && delEqMut.mutate(e.id)}>
                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* User Assignments */}
                <TabsContent value="access" className="mt-4 space-y-4">
                    <Card>
                        <CardHeader><CardTitle className="text-base">Assign Project & Station to Site User</CardTitle></CardHeader>
                        <CardContent>
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    saveAsgMut.mutate({
                                        user_id: Number(asgForm.user_id),
                                        project_id: Number(asgForm.project_id),
                                        station_id: asgForm.station_id ? Number(asgForm.station_id) : null,
                                        can_edit_dpr: asgForm.can_edit_dpr,
                                        can_delete: asgForm.can_delete,
                                    });
                                }}
                                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                            >
                                <div>
                                    <label className="text-xs font-medium block mb-1">User *</label>
                                    <select required className="h-9 w-full rounded border px-2 text-sm" value={asgForm.user_id} onChange={(e) => setAsgForm({ ...asgForm, user_id: e.target.value })}>
                                        <option value="">Select User</option>
                                        {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-medium block mb-1">Project *</label>
                                    <select required className="h-9 w-full rounded border px-2 text-sm" value={asgForm.project_id} onChange={(e) => setAsgForm({ ...asgForm, project_id: e.target.value, station_id: "" })}>
                                        <option value="">Select Project</option>
                                        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-medium block mb-1">Station (Optional)</label>
                                    <select className="h-9 w-full rounded border px-2 text-sm" value={asgForm.station_id} onChange={(e) => setAsgForm({ ...asgForm, station_id: e.target.value })}>
                                        <option value="">All Stations in Project</option>
                                        {stations.filter((s) => !asgForm.project_id || String(s.project_id) === asgForm.project_id).map((s) => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex gap-4 text-xs py-2">
                                    <label className="flex items-center gap-1.5">
                                        <input type="checkbox" checked={asgForm.can_edit_dpr} onChange={(e) => setAsgForm({ ...asgForm, can_edit_dpr: e.target.checked })} />
                                        Can Edit DPR
                                    </label>
                                    <label className="flex items-center gap-1.5">
                                        <input type="checkbox" checked={asgForm.can_delete} onChange={(e) => setAsgForm({ ...asgForm, can_delete: e.target.checked })} />
                                        Can Delete
                                    </label>
                                </div>
                                <Button type="submit" disabled={saveAsgMut.isPending}>Assign Access</Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">User</th>
                                        <th className="p-3 text-left">Project</th>
                                        <th className="p-3 text-left">Station</th>
                                        <th className="p-3 text-center">Edit DPR</th>
                                        <th className="p-3 text-center">Delete</th>
                                        <th className="p-3 text-center">Remove</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {assignments.map((a) => (
                                        <tr key={a.id} className="border-b">
                                            <td className="p-3 font-medium">{a.user_name} <span className="text-xs text-muted-foreground">({a.user_email})</span></td>
                                            <td className="p-3">{a.project_name}</td>
                                            <td className="p-3">{a.station_name}</td>
                                            <td className="p-3 text-center">{a.can_edit_dpr ? "Yes" : "No"}</td>
                                            <td className="p-3 text-center">{a.can_delete ? "Yes" : "No"}</td>
                                            <td className="p-3 text-center">
                                                <Button size="icon" variant="ghost" onClick={() => delAsgMut.mutate(a.id)}>
                                                    <Trash2 className="h-4 w-4 text-red-500" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Audit Logs */}
                <TabsContent value="audit" className="mt-4">
                    <Card>
                        <CardContent className="p-0 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/60 border-b">
                                    <tr>
                                        <th className="p-3 text-left">Time</th>
                                        <th className="p-3 text-left">User</th>
                                        <th className="p-3 text-left">Module</th>
                                        <th className="p-3 text-left">Action</th>
                                        <th className="p-3 text-left">Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {auditLogs.map((l) => (
                                        <tr key={l.id} className="border-b">
                                            <td className="p-3 text-xs whitespace-nowrap">{fmtDateTime(l.performed_at)}</td>
                                            <td className="p-3">{l.performed_by}</td>
                                            <td className="p-3">{l.entity_type} #{l.entity_id}</td>
                                            <td className="p-3"><Badge variant={l.action === "DELETE" ? "destructive" : "outline"}>{l.action}</Badge></td>
                                            <td className="p-3 text-xs">{l.details}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Station Modal */}
            <Dialog open={stModal} onOpenChange={setStModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>{editingSt ? "Edit Station" : "Add Station"}</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveStMut.mutate({ ...stForm, project_id: Number(stForm.project_id) });
                        }}
                        className="space-y-3"
                    >
                        <div>
                            <label className="text-xs font-medium block mb-1">Project *</label>
                            <select required className="h-9 w-full rounded border px-2 text-sm" value={stForm.project_id} onChange={(e) => setStForm({ ...stForm, project_id: e.target.value })}>
                                <option value="">Select Project</option>
                                {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.client_name})</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Station Name *</label>
                            <input required className="h-9 w-full rounded border px-2 text-sm" value={stForm.name} onChange={(e) => setStForm({ ...stForm, name: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Station Code</label>
                                <input className="h-9 w-full rounded border px-2 text-sm" value={stForm.code} onChange={(e) => setStForm({ ...stForm, code: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Status</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={stForm.status} onChange={(e) => setStForm({ ...stForm, status: e.target.value })}>
                                    <option value="Active">Active</option>
                                    <option value="Inactive">Inactive</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Location</label>
                            <input className="h-9 w-full rounded border px-2 text-sm" value={stForm.location} onChange={(e) => setStForm({ ...stForm, location: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setStModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveStMut.isPending}>Save Station</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Equipment Modal */}
            <Dialog open={eqModal} onOpenChange={setEqModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>{editingEq ? "Edit Equipment" : "Add Equipment"}</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveEqMut.mutate({
                                ...eqForm,
                                project_id: eqForm.project_id ? Number(eqForm.project_id) : null,
                                station_id: eqForm.station_id ? Number(eqForm.station_id) : null,
                            });
                        }}
                        className="space-y-3"
                    >
                        <div>
                            <label className="text-xs font-medium block mb-1">Equipment Name *</label>
                            <input required className="h-9 w-full rounded border px-2 text-sm" value={eqForm.name} onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Code</label>
                                <input className="h-9 w-full rounded border px-2 text-sm" value={eqForm.code} onChange={(e) => setEqForm({ ...eqForm, code: e.target.value })} />
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Type</label>
                                <input className="h-9 w-full rounded border px-2 text-sm" value={eqForm.equipment_type} onChange={(e) => setEqForm({ ...eqForm, equipment_type: e.target.value })} placeholder="e.g. Drilling Rig" />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-medium block mb-1">Project (Optional)</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={eqForm.project_id} onChange={(e) => setEqForm({ ...eqForm, project_id: e.target.value, station_id: "" })}>
                                    <option value="">All Projects</option>
                                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-medium block mb-1">Station (Optional)</label>
                                <select className="h-9 w-full rounded border px-2 text-sm" value={eqForm.station_id} onChange={(e) => setEqForm({ ...eqForm, station_id: e.target.value })}>
                                    <option value="">All Stations</option>
                                    {stations.filter((s) => !eqForm.project_id || String(s.project_id) === eqForm.project_id).map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-medium block mb-1">Status</label>
                            <select className="h-9 w-full rounded border px-2 text-sm" value={eqForm.status} onChange={(e) => setEqForm({ ...eqForm, status: e.target.value })}>
                                <option value="Active">Active</option>
                                <option value="Maintenance">Maintenance</option>
                                <option value="Inactive">Inactive</option>
                            </select>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setEqModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveEqMut.isPending}>Save Equipment</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
