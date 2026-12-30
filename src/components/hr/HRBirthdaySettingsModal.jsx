import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Cake, Search, Loader2, CheckSquare, Square } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchHRBirthdaySettings, updateHRBirthdaySettings } from "@/lib/api";

export default function HRBirthdaySettingsModal({ open, onOpenChange }) {
    const qc = useQueryClient();
    const [search, setSearch] = useState("");
    const [selectedIds, setSelectedIds] = useState(new Set());

    const { data, isLoading } = useQuery({
        queryKey: ["hr-birthday-settings"],
        queryFn: fetchHRBirthdaySettings,
        enabled: open,
    });

    useEffect(() => {
        if (open && data?.items) {
            setSelectedIds(new Set(data.items.filter((i) => i.is_selected).map((i) => i.employee_id)));
        }
        if (!open) {
            setSearch("");
        }
    }, [open, data]);

    const items = data?.items || [];

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return items;
        return items.filter(
            (e) =>
                e.name?.toLowerCase().includes(q) ||
                e.employee_code?.toLowerCase().includes(q) ||
                e.designation?.toLowerCase().includes(q) ||
                e.birthday_label?.toLowerCase().includes(q)
        );
    }, [items, search]);

    const toggleOne = (id) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const selectAllFiltered = () => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            filtered.forEach((e) => {
                if (e.date_of_birth) next.add(e.employee_id);
            });
            return next;
        });
    };

    const clearAll = () => setSelectedIds(new Set());

    const saveMutation = useMutation({
        mutationFn: () => updateHRBirthdaySettings(Array.from(selectedIds)),
        onSuccess: (res) => {
            toast.success(`Birthday Display settings saved (${res?.selected_count ?? selectedIds.size} selected).`);
            qc.invalidateQueries({ queryKey: ["hr-birthday-settings"] });
            qc.invalidateQueries({ queryKey: ["hr-dashboard"] });
            qc.invalidateQueries({ queryKey: ["hr-today-birthdays"] });
            onOpenChange(false);
        },
        onError: (err) => toast.error(err.message || "Failed to save birthday settings."),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-pink-100 text-pink-600">
                            <Cake className="h-4 w-4" />
                        </span>
                        Birthday Display Management
                    </DialogTitle>
                    <p className="text-xs text-muted-foreground">
                        Select employees whose birthdays should be highlighted on the HR Dashboard. DOB is automatically fetched from Employee Details.
                    </p>
                </DialogHeader>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search by Name, Emp Code, Designation or Date..."
                            className="pl-9 h-9 text-xs"
                        />
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold text-pink-700 bg-pink-50 border border-pink-200 px-2.5 py-1 rounded-full">
                            {selectedIds.size} selected
                        </span>
                        <Button type="button" variant="outline" size="sm" onClick={selectAllFiltered} className="h-8 text-[11px]">
                            Select All
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={clearAll} className="h-8 text-[11px]">
                            Clear
                        </Button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto border rounded-lg divide-y min-h-[260px] max-h-[420px]">
                    {isLoading ? (
                        <div className="py-12 text-center text-muted-foreground text-xs">
                            <Loader2 className="h-4 w-4 animate-spin inline mr-2" />
                            Loading employees...
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="py-12 text-center text-muted-foreground text-xs">
                            No employees found.
                        </div>
                    ) : (
                        filtered.map((emp) => {
                            const checked = selectedIds.has(emp.employee_id);
                            return (
                                <label
                                    key={emp.employee_id}
                                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                        checked ? "bg-pink-50/60 hover:bg-pink-50" : "hover:bg-muted/40"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleOne(emp.employee_id)}
                                            className="sr-only"
                                        />
                                        {checked ? (
                                            <CheckSquare className="h-4 w-4 text-pink-600 shrink-0" />
                                        ) : (
                                            <Square className="h-4 w-4 text-muted-foreground shrink-0" />
                                        )}
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-semibold text-foreground truncate">
                                                    {emp.name}
                                                </span>
                                                {emp.is_today && (
                                                    <span className="text-[10px] font-bold bg-pink-600 text-white px-1.5 py-0.5 rounded-full shrink-0">
                                                        Today! 🎂
                                                    </span>
                                                )}
                                                {!emp.is_active && (
                                                    <span className="text-[10px] font-medium bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full shrink-0">
                                                        Inactive
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-muted-foreground truncate">
                                                {emp.employee_code}
                                                {emp.designation ? ` • ${emp.designation}` : ""}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                        {emp.birthday_label ? (
                                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground bg-muted px-2 py-0.5 rounded-md">
                                                🎂 {emp.birthday_label}
                                            </span>
                                        ) : (
                                            <span className="text-[11px] text-amber-600 font-medium">
                                                No DOB
                                            </span>
                                        )}
                                    </div>
                                </label>
                            );
                        })
                    )}
                </div>

                <DialogFooter className="pt-2 border-t">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        onClick={() => saveMutation.mutate()}
                        disabled={saveMutation.isPending}
                        className="bg-pink-600 hover:bg-pink-700 text-white"
                    >
                        {saveMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                        Save Selection
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
