/*
 * Suman Home Appliances – File Upload Portal
 * REQUIREMENTS
 * - Concurrent users; each uploads 1 or many files in one submission.
 * - Allowed: all common image formats, PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX (+ODF, CSV).
 *   Everything else (zip, archives, executables, macro-enabled Office) rejected.
 * - Minimal UI: land, pick files, enter name/phone, send. Very fast load.
 * - Languages: English (default), Bengali, Hindi.
 * - Business name: "Suman Home Appliances".
 * - Admin only (server side): download files, delete files, set global default and see each job and open jobs individually
 *   auto-delete timer, set custom timer per batch.
 * - Hosting: Vercel free hobby. Storage: Cloudflare R2 (free tier). Keep storage clean.
 * - Future: Common Services Center style services, appointments, user management.
 * - minimal foolfroof UI/UX and avoid n+1 queries, also admin can ondemand remove jobs and that will remove everything related to that particular job including the files
 */
import LangSwitch from "@/components/LangSwitch";
import UploadForm from "@/components/UploadForm";
import { DICTS } from "@/lib/dicts";
import { formatDuration, t, type Lang } from "@/lib/i18n";
import { getSettingsSafe } from "@/lib/settings";

// Static, served from the CDN. Limits and retention come from admin settings;
// saving settings revalidates this page, and it also refreshes every 10 minutes.
export const revalidate = 600;

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang as Lang;
  const d = DICTS[lang];
  const s = await getSettingsSafe();
  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 pb-10 pt-5">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold leading-tight">{d.business}</h1>
          <p className="text-sm text-neutral-600">{d.tagline}</p>
        </div>
        <LangSwitch current={lang} />
      </header>
      <UploadForm lang={lang} d={d} limits={{ maxFiles: s.maxFiles, maxFileMb: s.maxFileMb, maxBatchMb: s.maxBatchMb }} />
      <p className="mt-6 text-center text-xs text-neutral-500">
        🔒 {t(d, "retention", { time: formatDuration(s.defaultTtlS, lang) })}
      </p>
    </main>
  );
}
