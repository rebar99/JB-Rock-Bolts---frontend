import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    fetchHRGroups,
    createHRGroup,
    updateHRGroup,
    deleteHRGroup,
} from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Layers, Pencil, Plus, Trash2, AlertTriangle, Check, X } from "lucide-react";

export default function HRGroupManagement() {
    const queryClient = useQueryClient();
    const [newGroupName, setNewGroupName] = useState("");
    const [adding, setAdding] = useState(false);

    const [editingId, setEditingId] = useState(null);
    const [editingName, setEditingName] = useState("");
    const [savingEdit, setSavingEdit] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const { data: groups = [], isLoading } = useQuery({
        queryKey: ["hr-groups"],
        queryFn: fetchHRGroups,
    });

    const invalidateAll = () => {
        queryClient.invalidateQueries({ queryKey: ["hr-groups"] });
        queryClient.invalidateQueries({ queryKey: ["hr-employees"] });
    };

    const handleAdd = async (e) => {
        e.preventDefault();
        const trimmed = newGroupName.trim();
        if (!trimmed) {
            toast.error("Please enter a Group Name");
            return;
        }
        if (groups.some((g) => g.name.trim().toLowerCase() === trimmed.toLowerCase())) {
            toast.error(`Group Name '${trimmed}' already exists`);
            return;
        }
        setAdding(true);
        try {
            await createHRGroup({ name: trimmed });
            toast.success(`Group Name '${trimmed}' added`);
            setNewGroupName("");
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to add Group Name");
        } finally {
            setAdding(false);
        }
    };

    const startEdit = (grp) => {
        setEditingId(grp.id);
        setEditingName(grp.name);
    };

    const handleSaveEdit = async () => {
        const trimmed = editingName.trim();
        if (!trimmed) {
            toast.error("Group Name cannot be empty");
            return;
        }
        if (groups.some((g) => g.id !== editingId && g.name.trim().toLowerCase() === trimmed.toLowerCase())) {
            toast.error(`Group Name '${trimmed}' already exists`);
            return;
        }
        setSavingEdit(true);
        try {
            await updateHRGroup(editingId, { name: trimmed });
            toast.success(`Group Name updated to '${trimmed}'`);
            setEditingId(null);
            setEditingName("");
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to update Group Name");
        } finally {
            setSavingEdit(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            const isAssigned = (deleteTarget.employee_count || 0) > 0;
            await deleteHRGroup(deleteTarget.id, isAssigned);
            toast.success(`Group Name '${deleteTarget.name}' deleted`);
            setDeleteTarget(null);
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to delete Group Name");
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="space-y-4">
            <Card className="p-4 border border-border">
                <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full space-y-1.5">
                        <Label className="text-xs font-semibold">New Group Name</Label>
                        <Input
                            placeholder="e.g. Staff, Worker, Site Engineer, Management..."
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            className="h-9 text-sm"
                        />
                    </div>
                    <Button type="submit" disabled={adding} className="h-9 px-4">
                        <Plus className="h-4 w-4 mr-1.5" />
                        {adding ? "Adding..." : "Add Group"}
                    </Button>
                </form>
            </Card>

            <Card className="overflow-hidden border border-border">
                <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-primary" />
                        <h3 className="text-sm font-semibold">Group Names ({groups.length})</h3>
                    </div>
                </div>

                {isLoading ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">Loading groups...</div>
                ) : groups.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                        No Group Names created yet. Add one above to get started.
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {groups.map((grp) => (
                            <div key={grp.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/20">
                                {editingId === grp.id ? (
                                    <div className="flex items-center gap-2 flex-1">
                                        <Input
                                            value={editingName}
                                            onChange={(e) => setEditingName(e.target.value)}
                                            className="h-8 text-sm max-w-xs"
                                            autoFocus
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-8 px-2.5"
                                            onClick={handleSaveEdit}
                                            disabled={savingEdit}
                                        >
                                            <Check className="h-3.5 w-3.5 mr-1" />
                                            Save
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 px-2.5"
                                            onClick={() => setEditingId(null)}
                                        >
                                            <X className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="font-medium text-sm text-foreground truncate">{grp.name}</span>
                                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0">
                                            {grp.employee_count || 0} employee{(grp.employee_count || 0) === 1 ? "" : "s"}
                                        </span>
                                    </div>
                                )}

                                {editingId !== grp.id && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 text-xs"
                                            onClick={() => startEdit(grp)}
                                        >
                                            <Pencil className="h-3.5 w-3.5 mr-1" />
                                            Edit
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                                            onClick={() => setDeleteTarget(grp)}
                                        >
                                            <Trash2 className="h-3.5 w-3.5 mr-1" />
                                            Delete
                                        </Button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-destructive" />
                            Delete Group Name
                        </DialogTitle>
                    </DialogHeader>
                    {deleteTarget && (
                        <div className="space-y-2 text-sm">
                            {(deleteTarget.employee_count || 0) > 0 ? (
                                <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md p-3">
                                    Group <strong>"{deleteTarget.name}"</strong> is currently assigned to{" "}
                                    <strong>{deleteTarget.employee_count}</strong> employee(s). Deleting it will
                                    unassign the group from those employees. Are you sure you want to continue?
                                </p>
                            ) : (
                                <p className="text-muted-foreground">
                                    Are you sure you want to delete Group Name <strong>"{deleteTarget.name}"</strong>?
                                </p>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleConfirmDelete} disabled={deleting}>
                            {deleting ? "Deleting..." : "Confirm Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
