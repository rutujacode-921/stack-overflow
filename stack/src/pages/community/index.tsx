import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Crown, Lock, MessageSquare, Send } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

export default function GoldCommunityPage() {
  const { user } = useAuth();
  const { t, formatDate } = useI18n();
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);

  const [form, setForm] = useState({
    title: "",
    content: "",
    category: "Architecture",
  });
  const [submitting, setSubmitting] = useState(false);
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const loadPosts = async () => {
    setLoading(true);
    try {
      const res = await axiosInstance.get("/features/community");
      setPosts(res.data.posts || []);
      setLocked(false);
    } catch (err: any) {
      if (err.response?.status === 403 || err.response?.status === 401) {
        setLocked(true);
      } else {
        toast.error(err.response?.data?.message || t("gold.loadFailed"));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setLocked(true);
      setLoading(false);
      return;
    }
    loadPosts();
  }, [user?._id]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;
    setSubmitting(true);
    try {
      const res = await axiosInstance.post("/features/community", form);
      setPosts((prev) => [res.data.post, ...prev]);
      setForm({ title: "", content: "", category: "Architecture" });
      toast.success(t("gold.published"));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.publishFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (postId: string) => {
    const body = (replyText[postId] || "").trim();
    if (!body) return;
    try {
      const res = await axiosInstance.post(
        `/features/community/${postId}/reply`,
        { body }
      );
      setPosts((prev) =>
        prev.map((p) => (p._id === postId ? res.data.post : p))
      );
      setReplyText((prev) => ({ ...prev, [postId]: "" }));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.commentFailed"));
    }
  };

  return (
    <Mainlayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <Badge className="bg-yellow-100 text-yellow-800 border border-yellow-300 mb-2">
              <Crown className="w-3.5 h-3.5 mr-1" /> {t("gold.badge")}
            </Badge>
            <h1 className="text-2xl font-bold text-gray-900">
              {t("gold.title")}
            </h1>
            <p className="text-sm text-gray-600">
              {t("gold.subtitle")}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-10">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-yellow-500" />
          </div>
        ) : locked ? (
          <Card className="border-2 border-yellow-300 bg-yellow-50/40">
            <CardContent className="p-8 text-center space-y-4">
              <Lock className="w-10 h-10 text-yellow-600 mx-auto" />
              <h2 className="text-xl font-semibold text-gray-900">
                {t("gold.required")}
              </h2>
              <p className="text-sm text-gray-600 max-w-md mx-auto">
                {t("gold.requiredBody")}
              </p>
              <Link href={user ? "/pricing" : "/auth"}>
                <Button className="bg-yellow-500 hover:bg-yellow-600 text-gray-900 font-semibold">
                  {user ? t("gold.upgrade") : t("gold.loginToUpgrade")}
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("gold.start")}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreatePost} className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Input
                      placeholder={t("gold.topic")}
                      value={form.title}
                      onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                      }
                    />
                    <select
                      className="border rounded px-3 py-2 text-sm bg-white"
                      value={form.category}
                      onChange={(e) =>
                        setForm({ ...form, category: e.target.value })
                      }
                    >
                      <option value="Architecture">{t("gold.cat.Architecture")}</option>
                      <option value="AMA">{t("gold.cat.AMA")}</option>
                      <option value="Code Review">{t("gold.cat.Code Review")}</option>
                      <option value="Showcase">{t("gold.cat.Showcase")}</option>
                    </select>
                  </div>
                  <Textarea
                    placeholder={t("gold.contentPlaceholder")}
                    value={form.content}
                    onChange={(e) =>
                      setForm({ ...form, content: e.target.value })
                    }
                  />
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-yellow-500 hover:bg-yellow-600 text-gray-900 font-semibold"
                  >
                    {submitting ? t("feed.publishing") : t("feed.publish")}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-4">
              {posts.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">
                  {t("gold.empty")}
                </p>
              ) : (
                posts.map((post) => (
                  <Card key={post._id}>
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-lg">{post.title}</CardTitle>
                        <Badge variant="secondary">{t(`gold.cat.${post.category}`)}</Badge>
                      </div>
                      <p className="text-xs text-gray-500">
                        {t("gold.by", { name: post.authorName })} •{" "}
                        {formatDate(post.createdAt)}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="text-sm text-gray-800 whitespace-pre-line">
                        {post.content}
                      </p>

                      <div className="border-t pt-3 space-y-2">
                        <p className="text-xs font-semibold text-gray-600 flex items-center gap-1">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {t("gold.replies", { count: post.replies?.length || 0 })}
                        </p>
                        {(post.replies || []).map((r: any, idx: number) => (
                          <div
                            key={idx}
                            className="bg-gray-50 rounded p-2 text-xs text-gray-700"
                          >
                            <span className="font-semibold">{r.authorName}: </span>
                            {r.body}
                          </div>
                        ))}
                        <div className="flex gap-2 pt-1">
                          <Input
                            placeholder={t("feed.replyPlaceholder")}
                            value={replyText[post._id] || ""}
                            onChange={(e) =>
                              setReplyText((prev) => ({
                                ...prev,
                                [post._id]: e.target.value,
                              }))
                            }
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleReply(post._id)}
                          >
                            <Send className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </Mainlayout>
  );
}
