import axiosInstance from "@/lib/axiosinstance";
import { cn } from "@/lib/utils";
import React, { useEffect, useRef, useState } from "react";

export interface MentionUser {
  _id: string;
  name: string;
  handle: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Ids of users picked from the autocomplete (the server re-checks them). */
  mentions: string[];
  onMentionsChange: (ids: string[]) => void;
  placeholder?: string;
  className?: string;
  rows?: number;
  maxLength?: number;
  autoFocus?: boolean;
  onSubmitShortcut?: () => void;
  ariaLabel?: string;
}

/** Textarea that suggests members after "@" and inserts @Handle. */
export default function MentionTextarea({
  value,
  onChange,
  mentions,
  onMentionsChange,
  placeholder,
  className,
  rows = 3,
  maxLength,
  autoFocus,
  onSubmitShortcut,
  ariaLabel,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<MentionUser[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }
    const handle = setTimeout(() => {
      axiosInstance
        .get("/feed/users/search", { params: { q: query } })
        .then((r) => {
          setResults(r.data.users || []);
          setActive(0);
        })
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(handle);
  }, [query]);

  const detect = (text: string, caret: number) => {
    const m = /(^|\s)@([\p{L}\p{N}_.]{1,30})$/u.exec(text.slice(0, caret));
    setQuery(m ? m[2] : null);
  };

  const pick = (u: MentionUser) => {
    const el = ref.current;
    if (!el) return;
    const caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@([\p{L}\p{N}_.]{1,30})$/u, `@${u.handle} `);
    const next = before + value.slice(caret);
    onChange(next);
    if (!mentions.includes(u._id)) onMentionsChange([...mentions, u._id]);
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  };

  return (
    <div className="relative">
      <textarea
        ref={ref}
        value={value}
        rows={rows}
        maxLength={maxLength}
        autoFocus={autoFocus}
        aria-label={ariaLabel || placeholder}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (results.length && query) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % results.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + results.length) % results.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(results[active]);
              return;
            }
            if (e.key === "Escape") {
              setQuery(null);
              return;
            }
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && onSubmitShortcut) {
            e.preventDefault();
            onSubmitShortcut();
          }
        }}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
        className={cn(
          "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 resize-y",
          className
        )}
      />
      {query && results.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-20 left-2 mt-1 w-64 max-h-56 overflow-auto rounded-md border bg-white shadow-lg text-sm"
        >
          {results.map((u, i) => (
            <li
              key={u._id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
              className={cn(
                "px-3 py-2 cursor-pointer flex flex-col",
                i === active ? "bg-blue-50" : "hover:bg-gray-50"
              )}
            >
              <span className="font-medium text-gray-900">{u.name}</span>
              <span className="text-xs text-gray-500">@{u.handle}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
