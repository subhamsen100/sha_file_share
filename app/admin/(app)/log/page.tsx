import { desc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { fmtDate } from "@/lib/time";

export default async function LogPage() {
  const rows = await db().select().from(schema.events).orderBy(desc(schema.events.at)).limit(300);
  return (
    <div>
      <h1 className="mb-3 text-lg font-semibold">Audit log</h1>
      <table className="w-full overflow-hidden rounded-xl border border-neutral-200 bg-white text-sm">
        <thead className="bg-neutral-50 text-left text-neutral-600">
          <tr><th className="p-2">When</th><th className="p-2">Who</th><th className="p-2">Action</th><th className="p-2">Job</th><th className="p-2">Detail</th></tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap p-2">{fmtDate(e.at)}</td>
              <td className="p-2">{e.actor}</td>
              <td className="p-2">{e.action}</td>
              <td className="p-2 font-mono">{e.target ?? ""}</td>
              <td className="max-w-xs truncate p-2 text-neutral-500">{e.detail ? JSON.stringify(e.detail) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
