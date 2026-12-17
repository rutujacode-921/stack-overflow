import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { AlertCircle, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

const AskQuestionPage = () => {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useI18n();
  const [formData, setFormData] = useState({
    title: "",
    body: "",
    tags: [] as string[],
  });
  const [newTag, setNewTag] = useState("");
  const [quota, setQuota] = useState<{
    planName: string;
    usedToday: number;
    limit: number | null;
  } | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    axiosInstance
      .get("/subscription/me")
      .then((res) => {
        setQuota({
          planName: res.data.effectivePlan?.name || "Free",
          usedToday: res.data.dailyUsage?.usedToday ?? 0,
          limit: res.data.dailyUsage?.limit ?? null,
        });
      })
      .catch(() => {});
  }, [user?._id]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error(t("ask.loginRequired"));
      router.push("/auth");
      return;
    }
    try {
      const res = await axiosInstance.post("/question/ask", {
        postquestiondata: {
          questiontitle: formData.title,
          questionbody: formData.body,
          questiontags: formData.tags,
          userposted: user.name,
          userid: user?._id,
        },
      });
      if (res.data.data) {
        toast.success(t("ask.posted"));
        router.push("/");
      }
    } catch (error: any) {
      const msg = error.response?.data?.message || t("common.error");
      if (error.response?.data?.code === "DAILY_LIMIT_REACHED") {
        setLimitError(msg);
      }
      toast.error(msg);
    }
  };

  const handleAddTag = (e: any) => {
    e.preventDefault();
    const trimmedTag = newTag.trim();
    if (trimmedTag && !formData.tags.includes(trimmedTag)) {
      setFormData({ ...formData, tags: [...formData.tags, trimmedTag] });
      setNewTag("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setFormData({
      ...formData,
      tags: formData.tags.filter((tag: any) => tag !== tagToRemove),
    });
  };

  const isLimitReached =
    quota && quota.limit !== null && quota.usedToday >= quota.limit;

  return (
    <Mainlayout>
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <h1 className="text-xl lg:text-2xl font-semibold">
            {t("ask.title")}
          </h1>
          {quota && (
            <div className="text-xs px-3 py-1.5 rounded-full bg-orange-50 border border-orange-200 text-orange-800 font-medium">
              {t("ask.planLabel", { plan: quota.planName })}{" "}
              {quota.limit === null
                ? t("ask.unlimited")
                : t("ask.usedToday", { used: quota.usedToday, limit: quota.limit })}
            </div>
          )}
        </div>

        {(isLimitReached || limitError) && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {limitError ||
                  t("ask.limitReached", { used: quota?.usedToday, limit: quota?.limit, plan: quota?.planName })}
              </span>
            </div>
            <Link href="/pricing">
              <Button size="sm" className="bg-orange-600 hover:bg-orange-700 text-white">
                {t("sub.upgrade")}
              </Button>
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg lg:text-xl">
                {t("ask.writingGood")}
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-6">
              <div>
                <Label htmlFor="title" className="text-base font-semibold">
                  {t("ask.titleLabel")}
                </Label>
                <p className="text-sm text-gray-600 mb-2">
                  {t("ask.titleHelp")}
                </p>
                <Input
                  id="title"
                  required
                  value={formData.title}
                  onChange={handleChange}
                  placeholder={t("ask.titlePlaceholder")}
                  className="w-full"
                />
              </div>

              <div>
                <Label htmlFor="body" className="text-base font-semibold">
                  {t("ask.bodyLabel")}
                </Label>
                <p className="text-sm text-gray-600 mb-2">
                  {t("ask.bodyHelp")}
                </p>
                <Textarea
                  id="body"
                  required
                  value={formData.body}
                  onChange={handleChange}
                  placeholder={t("ask.bodyPlaceholder")}
                  className="min-h-32 lg:min-h-48 w-full"
                />
              </div>
              <div>
                <Label htmlFor="tags" className="text-base font-semibold">
                  {t("ask.tags")}
                </Label>
                <p className="text-sm text-gray-600 mb-2">
                  {t("ask.tagsHelp")}
                </p>
                <div className="flex gap-2 mb-2">
                  <Input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder={t("ask.tagsPlaceholder")}
                    className="w-full"
                  />
                  <Button
                    onClick={handleAddTag}
                    variant="outline"
                    size="sm"
                    type="button"
                    className="bg-orange-600 text-white"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {formData.tags.map((tag: any) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="bg-orange-100 text-orange-800 flex items-center gap-1"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="ml-1 hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-4">
                <Button type="submit" className="bg-blue-600 text-white">
                  {t("ask.submit")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      </div>
    </Mainlayout>
  );
};

export default AskQuestionPage;
