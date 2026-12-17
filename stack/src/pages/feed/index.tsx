import Composer from "@/components/feed/Composer";
import PostCard from "@/components/feed/PostCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Hash, Loader2, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";

type Mode = "latest" | "following" | "trending" | "bookmarks";
const MODES: Mode[] = ["latest", "following", "trending", "bookmarks"];
const PAGE_SIZE = 10;

export default function FeedPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const tag = typeof router.query.tag === "string" ? router.query.tag.toLowerCase() : "";
  const queryMode = typeof router.query.mode === "string" ? (router.query.mode as Mode) : null;
  const mode: Mode = queryMode && MODES.includes(queryMode) ? queryMode : "latest";

  const [posts, setPosts] = useState<any[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [page, setPage] = useState<number | null>(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hashtags, setHashtags] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const sentinel = useRef<HTMLDivElement>(null);
  // Guards against out-of-order responses after the tab or tag changes.
  const requestId = useRef(0);
  const loadingRef = useRef(false);

  const fetchPage = useCallback(
    async (reset: boolean) => {
      if (loadingRef.current && !reset) return;
      const id = ++requestId.current;
      loadingRef.current = true;
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, any> = { mode, limit: PAGE_SIZE };
        if (tag) params.tag = tag;
        if (!reset) {
          if (mode === "trending") params.page = page;
          else if (cursor) params.cursor = cursor;
        }
        const res = await axiosInstance.get("/feed", { params });
        if (id !== requestId.current) return;
        setPosts((prev) => {
          const base = reset ? [] : prev;
          const seen = new Set(base.map((p) => p._id));
          return [...base, ...res.data.posts.filter((p: any) => !seen.has(p._id))];
        });
        setCursor(res.data.nextCursor ?? null);
        setPage(res.data.nextPage ?? null);
        setHasMore(Boolean(res.data.hasMore));
      } catch (err: any) {
        if (id !== requestId.current) return;
        setError(err.response?.data?.message || t("feed.loadFailed"));
        setHasMore(false);
      } finally {
        if (id === requestId.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [mode, tag, cursor, page, t]
  );

  // Reset whenever the tab or hashtag changes.
  useEffect(() => {
    if (!router.isReady) return;
    if ((mode === "following" || mode === "bookmarks") && !user) {
      setPosts([]);
      setHasMore(false);
      return;
    }
    setPosts([]);
    setCursor(null);
    setPage(0);
    setHasMore(true);
    fetchPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, tag, router.isReady, user?._id]);

  // Infinite scroll: load the next page as the sentinel nears the viewport.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadingRef.current && posts.length > 0) fetchPage(false);
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [fetchPage, hasMore, posts.length]);

  useEffect(() => {
    axiosInstance
      .get("/feed/hashtags/trending")
      .then((r) => setHashtags(r.data.hashtags || []))
      .catch(() => {});
    if (user) {
      axiosInstance
        .get("/feed/users/suggestions")
        .then((r) => setSuggestions(r.data.users || []))
        .catch(() => {});
    }
  }, [user?._id]);

  const setQuery = (next: { mode?: Mode; tag?: string | null }) => {
    const q: Record<string, string> = {};
    const m = next.mode ?? mode;
    const tg = next.tag === undefined ? tag : next.tag;
    if (m !== "latest") q.mode = m;
    if (tg) q.tag = tg;
    router.push({ pathname: "/feed", query: q }, undefined, { shallow: true, scroll: false });
  };

  const followSuggestion = async (u: any) => {
    try {
      await axiosInstance.post(`/feed/follow/${u._id}`);
      setSuggestions((prev) => prev.filter((s) => s._id !== u._id));
      setPosts((prev) => prev.map((p) => (p.author._id === u._id ? { ...p, followingAuthor: true } : p)));
      toast.success(t("feed.nowFollowing", { name: u.name }));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("common.error"));
    }
  };

  const needsLogin = (mode === "following" || mode === "bookmarks") && !user;

  return (
    <Mainlayout>
      <div className="max-w-6xl mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_280px] gap-6">
        <div className="space-y-4 min-w-0">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t("feed.title")}</h1>
            <p className="text-sm text-gray-600">{t("feed.subtitle")}</p>
          </div>

          <div role="tablist" className="flex gap-1 border-b overflow-x-auto">
            {MODES.map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setQuery({ mode: m })}
                className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${
                  mode === m
                    ? "border-blue-600 text-blue-700 font-semibold"
                    : "border-transparent text-gray-600 hover:text-gray-900"
                }`}
              >
                {t(`feed.tab.${m}`)}
              </button>
            ))}
          </div>

          {tag && (
            <div className="flex items-center gap-2 text-sm bg-blue-50 border border-blue-200 rounded px-3 py-2">
              <Hash className="w-4 h-4 text-blue-600" />
              <span>{t("feed.showingTag", { tag })}</span>
              <button
                className="ml-auto text-gray-500 hover:text-gray-800"
                onClick={() => setQuery({ tag: null })}
                aria-label={t("feed.clearTag")}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {user && !tag && (mode === "latest" || mode === "following") && (
            <Composer onCreated={(p) => setPosts((prev) => [p, ...prev])} />
          )}

          {needsLogin ? (
            <Card>
              <CardContent className="p-6 text-center space-y-3">
                <p className="text-sm text-gray-600">{t("feed.loginForTab")}</p>
                <Link href="/auth">
                  <Button>{t("nav.login")}</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {posts.map((p) => (
                <PostCard
                  key={p._id}
                  post={p}
                  onChange={(np) => setPosts((prev) => prev.map((x) => (x._id === np._id ? np : x)))}
                  onRemove={(id) => setPosts((prev) => prev.filter((x) => x._id !== id))}
                  onFollowChange={(authorId, following) =>
                    setPosts((prev) =>
                      prev.map((x) => (x.author._id === authorId ? { ...x, followingAuthor: following } : x))
                    )
                  }
                />
              ))}
              {loading && (
                <div className="flex justify-center py-6" aria-live="polite">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span className="sr-only">{t("common.loading")}</span>
                </div>
              )}
              {error && (
                <div className="text-center text-sm text-red-600 space-y-2">
                  <p>{error}</p>
                  <Button size="sm" variant="outline" onClick={() => { setHasMore(true); fetchPage(posts.length === 0); }}>
                    {t("common.retry")}
                  </Button>
                </div>
              )}
              {!loading && !error && posts.length === 0 && (
                <p className="text-center text-sm text-gray-500 py-10">
                  {mode === "following"
                    ? t("feed.emptyFollowing")
                    : mode === "bookmarks"
                    ? t("feed.emptySaved")
                    : t("feed.empty")}
                </p>
              )}
              {!loading && !hasMore && posts.length > 0 && (
                <p className="text-center text-xs text-gray-400 py-4">{t("feed.end")}</p>
              )}
              <div ref={sentinel} aria-hidden className="h-1" />
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-orange-600" /> {t("feed.trendingTags")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {hashtags.length === 0 ? (
                <p className="text-xs text-gray-500">{t("feed.noTags")}</p>
              ) : (
                <ul className="space-y-1.5">
                  {hashtags.map((h) => (
                    <li key={h.tag}>
                      <button
                        onClick={() => setQuery({ tag: h.tag })}
                        className="w-full flex items-center justify-between text-sm hover:bg-gray-50 rounded px-1 py-0.5"
                      >
                        <span className="text-blue-700 font-medium">#{h.tag}</span>
                        <span className="text-xs text-gray-500">{t("feed.postsCount", { count: h.posts })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {user && suggestions.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("feed.whoToFollow")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {suggestions.map((u) => (
                  <div key={u._id} className="flex items-center justify-between gap-2">
                    <Link href={`/users/${u._id}`} className="min-w-0">
                      <div className="text-sm font-medium truncate hover:underline">{u.name}</div>
                      <div className="text-xs text-gray-500">
                        {u.reputation} {t("common.rep")}
                      </div>
                    </Link>
                    <Button size="sm" variant="outline" onClick={() => followSuggestion(u)}>
                      {t("feed.follow")}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </Mainlayout>
  );
}
