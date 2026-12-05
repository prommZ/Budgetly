"use client";

import { useRef, useState } from "react";
import { AttachmentMeta } from "@/types";
import {
  deleteUserAttachment,
  uploadUserAttachment,
  validateAttachmentFile,
} from "@/lib/firebase/storage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Paperclip, Eye, Download, Trash2, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";

interface AttachmentFieldProps {
  uid: string;
  recordType: "expenses" | "income" | "bills" | "goals" | "receipts";
  value: AttachmentMeta | null | undefined;
  onChange: (meta: AttachmentMeta | null) => void;
  disabled?: boolean;
}

export function AttachmentField({
  uid,
  recordType,
  value,
  onChange,
  disabled,
}: AttachmentFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateAttachmentFile(file);
    if (!check.valid) {
      toast.error(check.error || "Invalid file");
      e.target.value = "";
      return;
    }

    setUploading(true);
    try {
      if (value?.path) {
        await deleteUserAttachment(value.path);
      }
      const meta = await uploadUserAttachment(uid, recordType, file);
      onChange(meta);
      toast.success("Attachment uploaded securely");
    } catch (err: any) {
      console.error("Attachment upload error:", err);
      toast.error(err?.message || "Failed to upload attachment");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRemove = async () => {
    if (!value) return;
    try {
      await deleteUserAttachment(value.path);
      onChange(null);
      toast.success("Attachment removed");
    } catch {
      onChange(null);
    }
  };

  const isPdf = value?.mimeType === "application/pdf";

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={handleFileChange}
        disabled={disabled || uploading}
      />

      {!value ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
          className="w-full justify-start rounded-xl bg-background/50 border-dashed border-input text-xs text-muted-foreground hover:text-foreground"
        >
          {uploading ? (
            <>
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin text-primary" />
              Uploading document...
            </>
          ) : (
            <>
              <Paperclip className="mr-2 h-3.5 w-3.5 text-primary" />
              Attach bill, receipt, or invoice (JPG, PNG, WebP, PDF • max 5 MB)
            </>
          )}
        </Button>
      ) : (
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-border bg-secondary/30">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-primary shrink-0" />
            <span className="text-xs font-medium truncate">{value.name}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-lg"
              onClick={() => setPreviewOpen(true)}
              title="Preview attachment"
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <a
              href={value.url}
              target="_blank"
              rel="noopener noreferrer"
              download={value.name}
              className="inline-flex items-center justify-center h-7 w-7 rounded-lg hover:bg-accent"
              title="Download attachment"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-lg text-destructive hover:bg-destructive/10"
              onClick={handleRemove}
              disabled={disabled}
              title="Remove attachment"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {value && (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent className="sm:max-w-[600px] premium-dropdown border-border">
            <DialogHeader>
              <DialogTitle className="text-sm truncate">{value.name}</DialogTitle>
            </DialogHeader>
            <div className="max-h-[70vh] overflow-auto rounded-xl border border-border bg-background/50 flex items-center justify-center p-2">
              {isPdf ? (
                <iframe src={value.url} className="w-full h-[60vh] rounded-lg" title={value.name} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={value.url}
                  alt={value.name}
                  className="max-h-[60vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
