"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

type Rule = {
  id: string;
  match_type: string;
  pattern: string;
  platform_code: string;
  priority: number;
  is_active: boolean;
};

function SortableRow({ rule }: { rule: Rule }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: rule.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2"
    >
      <button type="button" className="cursor-grab text-muted-foreground" {...attributes} {...listeners}>
        ⋮⋮
      </button>
      <div className="min-w-0 flex-1">
        <div className="font-mono text-sm">{rule.pattern}</div>
        <div className="text-xs text-muted-foreground">
          {rule.match_type} · {rule.platform_code} · prioritas {rule.priority}
        </div>
      </div>
      <StatusBadge value={rule.is_active ? "aktif" : "nonaktif"} />
    </div>
  );
}

export function SortableRules({ rules }: { rules: Rule[] }) {
  const router = useRouter();
  const [items, setItems] = useState(rules);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const ids = useMemo(() => items.map((i) => i.id), [items]);

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((i) => i.id === active.id);
    const newIndex = items.findIndex((i) => i.id === over.id);
    const next = arrayMove(items, oldIndex, newIndex).map((item, index) => ({
      ...item,
      priority: (index + 1) * 10,
    }));
    setItems(next);
    const res = await fetch("/api/routing-rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: next.map((i) => ({ id: i.id, priority: i.priority })) }),
    });
    if (!res.ok) {
      toast.error("Gagal menyimpan urutan prioritas");
      return;
    }
    toast.success("Prioritas routing diperbarui");
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="grid gap-2">
            {items.map((rule) => (
              <SortableRow key={rule.id} rule={rule} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <p className="text-xs text-muted-foreground">Seret baris untuk mengubah prioritas. Nilai lebih kecil dievaluasi lebih dulu.</p>
      <Button type="button" variant="outline" onClick={() => router.refresh()}>
        Muat ulang
      </Button>
    </div>
  );
}
