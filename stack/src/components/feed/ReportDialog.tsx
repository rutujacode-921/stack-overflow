import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import React, { useState } from "react";
import { toast } from "react-toastify";

const REASONS = ["spam", "harassment", "hate", "nsfw", "misinformation", "other"] as const;

export default function ReportDialog({
  postId,
  open,
  onClose,
}: {
  postId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState<(typeof REASONS)[number]>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/feed/${postId}/report`, { reason, details });
      toast.success(res.data.message || t("report.thanks"));
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("report.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md bg-white text-gray-900">
        <DialogHeader>
          <DialogTitle>{t("report.title")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium mb-1">{t("report.reason")}</legend>
            {REASONS.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm">
                <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
                {t(`report.reasons.${r}`)}
              </label>
            ))}
          </fieldset>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={t("report.detailsPlaceholder")}
            maxLength={1000}
            rows={3}
            className="w-full border rounded px-2 py-1 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={busy} className="bg-red-600 hover:bg-red-700 text-white">
              {t("report.submit")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
