"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function RichTextEditor({
  noteKey,
  title,
  initial,
}: {
  noteKey: "dlq_sop" | "fallback_escalation";
  title: string;
  initial: Record<string, unknown> | null;
}) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: (initial as object) ?? { type: "doc", content: [{ type: "paragraph" }] },
    immediatelyRender: false,
  });

  return (
    <div className="grid gap-2 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        <Button
          type="button"
          size="sm"
          onClick={async () => {
            if (!editor) return;
            const res = await fetch("/api/settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                note: { note_key: noteKey, title, content: editor.getJSON() },
              }),
            });
            if (!res.ok) toast.error("Gagal menyimpan catatan");
            else toast.success("Catatan disimpan");
          }}
        >
          Simpan
        </Button>
      </div>
      <div className="min-h-32 rounded-lg border bg-background p-2">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
