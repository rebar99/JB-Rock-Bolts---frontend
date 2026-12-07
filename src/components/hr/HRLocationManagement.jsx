import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    fetchHRLocationList,
    createHRLocation,
    updateHRLocation,
    deleteHRLocation,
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
import { MapPin, Pencil, Plus, Trash2, AlertTriangle, Check, X } from "lucide-react";

export default function HRLocationManagement() {
    const queryClient = useQueryClient();
    const [newLocationName, setNewLocationName] = useState("");
    const [adding, setAdding] = useState(false);

    const [editingId, setEditingId] = useState(null);
    const [editingName, setEditingName] = useState("");
    const [savingEdit, setSavingEdit] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const { data: locations = [], isLoading } = useQuery({
        queryKey: ["hr-locations"],
        queryFn: fetchHRLocationList,
    });

    const invalidateAll = () => {
        queryClient.invalidateQueries({ queryKey: ["hr-locations"] });
        queryClient.invalidateQueries({ queryKey: ["hr-meta-locations"] });
        queryClient.invalidateQueries({ queryKey: ["hr-employees"] });
        queryClient.invalidateQueries({ queryKey: ["hr-attendance"] });
    };

    const handleAdd = async (e) => {
        e.preventDefault();
        const trimmed = newLocationName.trim();
        if (!trimmed) {
            toast.error("Please enter a Location");
            return;
        }
        if (locations.some((l) => l.name.trim().toLowerCase() === trimmed.toLowerCase())) {
            toast.error(`Location '${trimmed}' already exists`);
            return;
        }
        setAdding(true);
        try {
            await createHRLocation({ name: trimmed });
            toast.success(`Location '${trimmed}' added`);
            setNewLocationName("");
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to add Location");
        } finally {
            setAdding(false);
        }
    };

    const startEdit = (loc) => {
        setEditingId(loc.id);
        setEditingName(loc.name);
    };

    const handleSaveEdit = async () => {
        const trimmed = editingName.trim();
        if (!trimmed) {
            toast.error("Location cannot be empty");
            return;
        }
        if (locations.some((l) => l.id !== editingId && l.name.trim().toLowerCase() === trimmed.toLowerCase())) {
            toast.error(`Location '${trimmed}' already exists`);
            return;
        }
        setSavingEdit(true);
        try {
            await updateHRLocation(editingId, { name: trimmed });
            toast.success(`Location updated to '${trimmed}'`);
            setEditingId(null);
            setEditingName("");
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to update Location");
        } finally {
            setSavingEdit(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            const isAssigned = (deleteTarget.employee_count || 0) > 0;
            await deleteHRLocation(deleteTarget.id, isAssigned);
            toast.success(`Location '${deleteTarget.name}' deleted`);
            setDeleteTarget(null);
            invalidateAll();
        } catch (err) {
            toast.error(err.message || "Failed to delete Location");
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="space-y-4">
            <Card className="p-4 border border-border">
                <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full space-y-1.5">
                        <Label className="text-xs font-semibold">New Location</Label>
                        <Input
                            placeholder="e.g. HO, Chandigarh Office, Siliguri Office, Re-Bar Plant..."
                            value={newLocationName}
                            onChange={(e) => setNewLocationName(e.target.value)}
                            className="h-9 text-sm"
                        />
                    </div>
                    <Button type="submit" disabled={adding} className="h-9 px-4">
                        <Plus className="h-4 w-4 mr-1.5" />
                        {adding ? "Adding..." : "Add Location"}
                    </Button>
                </form>
            </Card>

            <Card className="overflow-hidden border border-border">
                <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-primary" />
                        <h3 className="text-sm font-semibold">Locations ({locations.length})</h3>
                    </div>
                </div>

                {isLoading ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">Loading locations...</div>
                ) : locations.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                        No Locations created yet. Add one above to get started.
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {locations.map((loc) => (
                            <div key={loc.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/20">
                                {editingId === loc.id ? (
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
                                        <span className="font-medium text-sm text-foreground truncate">{loc.name}</span>
                                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0">
                                            {loc.employee_count || 0} employee{(loc.employee_count || 0) === 1 ? "" : "s"}
                                        </span>
                                    </div>
                                )}

                                {editingId !== loc.id && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 text-xs"
                                            onClick={() => startEdit(loc)}
                                        >
                                            <Pencil className="h-3.5 w-3.5 mr-1" />
                                            Edit
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                                            onClick={() => setDeleteTarget(loc)}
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
                            Delete Location
                        </DialogTitle>
                    </DialogHeader>
                    {deleteTarget && (
                        <div className="space-y-2 text-sm">
                            {(deleteTarget.employee_count || 0) > 0 ? (
                                <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md p-3">
                                    Location <strong>"{deleteTarget.name}"</strong> is currently assigned to{" "}
                                    <strong>{deleteTarget.employee_count}</strong> employee(s). Deleting it will
                                    unassign the location from those employees. Are you sure you want to continue?
                                </p>
                            ) : (
                                <p className="text-muted-foreground">
                                    Are you sure you want to delete Location <strong>"{deleteTarget.name}"</strong>?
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
