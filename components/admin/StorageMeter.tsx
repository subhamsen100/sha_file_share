import { formatBytes } from "@/lib/text";

const LIMIT = 10 * 1024 ** 3;

export default function StorageMeter({ used }: { used: number }) {
  const pct = Math.min(100, (used / LIMIT) * 100);
  const warn = pct >= 80;
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-amber-300 bg-amber-50" : "border-neutral-200 bg-white"}`}>
      <div className="flex justify-between text-sm">
        <span className="font-medium">Storage</span>
        <span className={warn ? "font-semibold text-amber-800" : "text-neutral-600"}>
          {formatBytes(used)} of 10 GB ({pct.toFixed(1)}%)
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200">
        <div className={`h-full ${warn ? "bg-amber-500" : "bg-blue-600"}`} style={{ width: `${pct}%` }} />
      </div>
      {warn && <p className="mt-2 text-xs text-amber-800">Over 80% used. Delete printed jobs or shorten the default timer.</p>}
    </div>
  );
}
