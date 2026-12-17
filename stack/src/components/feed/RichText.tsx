import { useI18n } from "@/lib/i18n";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";

interface Mention {
  userId: string;
  handle: string;
}

const TOKEN = /(#[\p{L}\p{N}_]{1,50})|(@[\p{L}\p{N}_.]{1,40})|(https?:\/\/[^\s<]+)/gu;

/**
 * Render post/comment text as React nodes (never as HTML): hashtags link to
 * the tag feed, verified mentions link to the profile, URLs become links.
 */
export function RichText({ text, mentions = [] }: { text: string; mentions?: Mention[] }) {
  const byHandle = new Map(mentions.map((m) => [m.handle.toLowerCase(), m.userId]));
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    const [tok] = m;
    if (m[1]) {
      const tag = tok.slice(1).toLowerCase();
      nodes.push(
        <Link key={i++} href={`/feed?tag=${encodeURIComponent(tag)}`} className="text-blue-600 hover:underline">
          {tok}
        </Link>
      );
    } else if (m[2]) {
      const handle = tok.slice(1).replace(/[.]+$/, "");
      const id = byHandle.get(handle.toLowerCase());
      nodes.push(
        id ? (
          <Link key={i++} href={`/users/${id}`} className="text-blue-600 font-medium hover:underline">
            @{handle}
          </Link>
        ) : (
          tok
        )
      );
      if (id && handle.length < tok.length - 1) nodes.push(tok.slice(handle.length + 1));
    } else {
      const url = tok.replace(/[).,!?]+$/, "");
      nodes.push(
        <a key={i++} href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline break-all">
          {url}
        </a>
      );
      if (url.length < tok.length) nodes.push(tok.slice(url.length));
    }
    last = start + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{nodes}</p>;
}

export function CodeBlock({ language, snippet }: { language?: string; snippet: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border bg-gray-900 text-gray-100 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-800 text-xs">
        <span className="font-mono text-gray-300">{language || t("feed.code")}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(snippet);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {}
          }}
          className="flex items-center gap-1 text-gray-300 hover:text-white"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? t("feed.copied") : t("feed.copy")}
        </button>
      </div>
      <pre className="p-3 text-xs overflow-x-auto max-h-96">
        <code>{snippet}</code>
      </pre>
    </div>
  );
}
