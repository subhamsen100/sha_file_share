import { notFound } from "next/navigation";
import BatchView from "@/components/admin/BatchView";
import { batchWithFiles } from "@/lib/admin-queries";

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await batchWithFiles(id);
  if (!data) notFound();
  return <BatchView data={JSON.parse(JSON.stringify(data))} />;
}
