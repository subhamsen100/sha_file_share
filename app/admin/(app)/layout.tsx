import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import LogoutButton from "@/components/admin/LogoutButton";
import { currentUser } from "@/lib/auth";
import { maybePurge } from "@/lib/cleanup";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u || u.role !== "admin") redirect("/admin/login");
  after(() => maybePurge()); // lazy purge, throttled to once per 5 minutes
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <nav className="flex items-center gap-1 border-b border-neutral-200 py-3 text-sm">
        <span className="mr-3 font-bold">Suman · Admin</span>
        <Link href="/admin" className="rounded px-2 py-1 hover:bg-neutral-200">Inbox</Link>
        <Link href="/admin/settings" className="rounded px-2 py-1 hover:bg-neutral-200">Settings</Link>
        <Link href="/admin/log" className="rounded px-2 py-1 hover:bg-neutral-200">Log</Link>
        <span className="ml-auto hidden text-neutral-500 sm:inline">{u.email}</span>
        <LogoutButton />
      </nav>
      <div className="pt-4">{children}</div>
    </div>
  );
}
