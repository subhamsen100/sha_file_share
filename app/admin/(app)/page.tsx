import Inbox from "@/components/admin/Inbox";
import { inbox } from "@/lib/admin-queries";

export default async function AdminHome() {
  const initial = await inbox("");
  return <Inbox initial={JSON.parse(JSON.stringify(initial))} />;
}
