"use client";

import { useState } from "react";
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
import { GripVertical } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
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
    <TableRow ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <TableCell>
        <button type="button" className="cursor-grab" {...attributes} {...listeners} aria-label="Geser prioritas">
          <GripVertical className="size-4" />
        </button>
      </TableCell>
      <TableCell>
        <Badge variant="outline">{rule.match_type}</Badge>
      </TableCell>
      <TableCell className="font-mono">{rule.pattern}</TableCell>
      <TableCell>{rule.platform_code}</TableCell>
      <TableCell>{rule.priority}</TableCell>
      <TableCell>{rule.is_active ? "Aktif" : "Nonaktif"}</TableCell>
    </TableRow>
  );
}

export function SortableRules({ initial }: { initial: Rule[] }) {
  const [rules, setRules] = useState(initial);
  const sensors = useSensors(useSensor(PointerSensor));
  const router = useRouter();

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = rules.findIndex((item) => item.id === active.id);
    const newIndex = rules.findIndex((item) => item.id === over.id);
    const next = arrayMove(rules, oldIndex, newIndex).map((item, index) => ({
      ...item,
      priority: (index + 1) * 10,
    }));
    setRules(next);
    const response = await fetch("/api/routing-rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: next.map((item) => ({ id: item.id, priority: item.priority })) }),
    });
    if (!response.ok) {
      toast.error("Gagal menyimpan urutan");
      return;
    }
    toast.success("Prioritas routing diperbarui");
    router.refresh();
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10" />
            <TableHead>Jenis</TableHead>
            <TableHead>Pattern</TableHead>
            <TableHead>Platform</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <SortableContext items={rules.map((rule) => rule.id)} strategy={verticalListSortingStrategy}>
          <TableBody>
            {rules.map((rule) => (
              <SortableRow key={rule.id} rule={rule} />
            ))}
          </TableBody>
        </SortableContext>
      </Table>
    </DndContext>
  );
}
