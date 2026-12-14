"use client";

import { LANG_LABEL, LANGS, type Lang } from "@/lib/i18n";

/** Plain links; the cookie makes "/" remember the choice (see proxy.ts). */
export default function LangSwitch({ current }: { current: Lang }) {
  return (
    <nav className="flex shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-white text-sm">
      {LANGS.map((l) => (
        <a
          key={l}
          href={l === "en" ? "/" : `/${l}`}
          hrefLang={l}
          aria-current={l === current ? "page" : undefined}
          onClick={() => (document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`)}
          className={`px-2.5 py-1.5 ${l === current ? "bg-blue-600 text-white" : "text-neutral-700"}`}
        >
          {LANG_LABEL[l]}
        </a>
      ))}
    </nav>
  );
}
