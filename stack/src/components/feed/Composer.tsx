import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Code2, ImagePlus, X } from "lucide-react";
import React, { useRef, useState } from "react";
import { toast } from "react-toastify";
import MentionTextarea from "./MentionTextarea";

export const POST_TYPES = ["update", "snippet", "showcase", "achievement"] as const;
const MAX_IMAGES = 4;
const MAX_DIMENSION = 1600;

/** Downscale large photos in the browser so uploads stay small (GIFs are kept as-is). */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      if (file.type === "image/gif") return resolve(dataUrl);
      const img = new Image();
      img.onerror = () => reject(new Error("decode failed"));
      img.onload = () => {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        if (scale === 1 && file.size < 900 * 1024) return resolve(dataUrl);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.85));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function Composer({ onCreated }: { onCreated: (post: any) => void }) {
  const { t } = useI18n();
  const [type, setType] = useState<(typeof POST_TYPES)[number]>("update");
  const [content, setContent] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [showCode, setShowCode] = useState(false);
  const [code, setCode] = useState({ language: "", snippet: "" });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).slice(0, MAX_IMAGES - images.length);
    if (files.length > list.length) toast.info(t("feed.maxImages", { count: MAX_IMAGES }));
    try {
      const urls = await Promise.all(
        list.filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type)).map(readImage)
      );
      setImages((prev) => [...prev, ...urls].slice(0, MAX_IMAGES));
    } catch {
      toast.error(t("feed.imageReadFailed"));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const submit = async () => {
    if (!content.trim() && !images.length && !code.snippet.trim()) return;
    setBusy(true);
    try {
      const res = await axiosInstance.post("/feed", {
        type,
        content,
        mentions,
        images,
        code: showCode ? code : undefined,
      });
      onCreated(res.data.post);
      setContent("");
      setMentions([]);
      setImages([]);
      setCode({ language: "", snippet: "" });
      setShowCode(false);
      setType("update");
      toast.success(t("feed.published"));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.publishFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("feed.postType")}>
          {POST_TYPES.map((pt) => (
            <button
              key={pt}
              type="button"
              role="radio"
              aria-checked={type === pt}
              onClick={() => {
                setType(pt);
                if (pt === "snippet") setShowCode(true);
              }}
              className={`text-xs px-3 py-1 rounded-full border ${
                type === pt
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              {t(`feed.type.${pt}`)}
            </button>
          ))}
        </div>

        <MentionTextarea
          value={content}
          onChange={setContent}
          mentions={mentions}
          onMentionsChange={setMentions}
          placeholder={t("feed.composerPlaceholder")}
          maxLength={5000}
          rows={3}
          onSubmitShortcut={submit}
        />

        {showCode && (
          <div className="space-y-2 rounded-md border p-2 bg-gray-50">
            <div className="flex gap-2">
              <input
                value={code.language}
                onChange={(e) => setCode({ ...code, language: e.target.value })}
                placeholder={t("feed.languagePlaceholder")}
                className="flex-1 rounded border px-2 py-1 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  setShowCode(false);
                  setCode({ language: "", snippet: "" });
                }}
                className="p-1 text-gray-500 hover:text-red-600"
                aria-label={t("feed.removeCode")}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={code.snippet}
              onChange={(e) => setCode({ ...code, snippet: e.target.value })}
              placeholder={t("feed.codePlaceholder")}
              rows={6}
              maxLength={10000}
              spellCheck={false}
              className="w-full rounded border px-2 py-1 font-mono text-xs bg-white"
            />
          </div>
        )}

        {images.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {images.map((src, i) => (
              <div key={i} className="relative aspect-square">
                <img src={src} alt="" className="w-full h-full object-cover rounded" />
                <button
                  type="button"
                  onClick={() => setImages(images.filter((_, j) => j !== i))}
                  className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5"
                  aria-label={t("feed.removeImage")}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              hidden
              onChange={(e) => addFiles(e.target.files)}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={images.length >= MAX_IMAGES}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="w-4 h-4 mr-1" /> {t("feed.addImage")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowCode(true)}>
              <Code2 className="w-4 h-4 mr-1" /> {t("feed.addCode")}
            </Button>
          </div>
          <Button
            onClick={submit}
            disabled={busy || (!content.trim() && !images.length && !code.snippet.trim())}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {busy ? t("feed.publishing") : t("feed.publish")}
          </Button>
        </div>
        <p className="text-xs text-gray-500">{t("feed.composerHint")}</p>
      </CardContent>
    </Card>
  );
}
