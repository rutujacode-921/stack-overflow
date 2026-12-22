import PostCard from "@/components/feed/PostCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Loader2, Newspaper } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

/** A member's community feed posts, shown on their public profile. */
export default function ProfilePosts({ userId }: { userId: string }) {
  const { t, errorText } = useI18n();
  const [posts, setPosts] = useState<any[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = async (reset: boolean) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = { mode: "user", userId, limit: 5 };
      if (!reset && cursor) params.cursor = cursor;
      const res = await axiosInstance.get("/feed", { params });
      if (id !== requestId.current) return;
      setPosts((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map((p) => p._id));
        return [...base, ...res.data.posts.filter((p: any) => !seen.has(p._id))];
      });
      setCursor(res.data.nextCursor ?? null);
      setHasMore(Boolean(res.data.hasMore));
    } catch (err: any) {
      if (id === requestId.current) setError(errorText(err, "feed.loadFailed"));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    setPosts([]);
    setCursor(null);
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return (
    <Card id="posts">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Newspaper className="w-5 h-5 text-blue-600" /> {t("profile.posts")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {posts.map((p) => (
          <PostCard
            key={p._id}
            post={p}
            onChange={(np) => setPosts((prev) => prev.map((x) => (x._id === np._id ? np : x)))}
            onRemove={(pid) => setPosts((prev) => prev.filter((x) => x._id !== pid))}
            onFollowChange={(authorId, following) =>
              setPosts((prev) =>
                prev.map((x) => (x.author._id === authorId ? { ...x, followingAuthor: following } : x))
              )
            }
          />
        ))}
        {loading && (
          <div className="flex justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {!loading && !error && posts.length === 0 && (
          <p className="text-sm text-gray-500">{t("profile.noPosts")}</p>
        )}
        {!loading && hasMore && (
          <div className="flex justify-center">
            <Button variant="outline" size="sm" onClick={() => load(false)}>
              {t("profile.morePosts")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
