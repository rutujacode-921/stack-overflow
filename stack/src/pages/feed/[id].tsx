import PostCard from "@/components/feed/PostCard";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";

export default function FeedPostPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useI18n();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const [post, setPost] = useState<any>(null);
  const [status, setStatus] = useState<"loading" | "ok" | "missing">("loading");

  useEffect(() => {
    if (!id) return;
    setStatus("loading");
    axiosInstance
      .get(`/feed/${id}`)
      .then((r) => {
        setPost(r.data.post);
        setStatus("ok");
      })
      .catch(() => setStatus("missing"));
  }, [id, user?._id]);

  return (
    <Mainlayout>
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/feed" className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline">
          <ArrowLeft className="w-4 h-4" /> {t("feed.back")}
        </Link>
        {status === "loading" && <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />}
        {status === "missing" && <p className="text-center text-gray-500 py-10">{t("feed.notFound")}</p>}
        {status === "ok" && post && (
          <PostCard
            post={post}
            defaultCommentsOpen
            onChange={setPost}
            onRemove={() => router.push("/feed")}
            onFollowChange={(_, following) => setPost((p: any) => ({ ...p, followingAuthor: following }))}
          />
        )}
      </div>
    </Mainlayout>
  );
}
