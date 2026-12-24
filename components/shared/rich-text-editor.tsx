"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function RichTextEditor({ initial }: { initial: Record<string, unknown> | null }) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: initial ?? { type: "doc", content: [{ type: "paragraph" }] },
    immediatelyRender: false,
  });

  async function save() {
    if (!editor) return;
    const response = await fetch("/api/settings/notes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: editor.getJSON() }),
    });
    if (!response.ok) {
      toast.error("Gagal menyimpan catatan");
      return;
    }
    toast.success("Catatan SOP disimpan");
  }

  return (
    <div className="space-y-3">
      <div className="min-h-40 rounded-lg border p-3">
        <EditorContent editor={editor} />
      </div>
      <Button type="button" onClick={save}>
        Simpan catatan
      </Button>
    </div>
  );
}
