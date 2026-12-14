import SettingsForm from "@/components/admin/SettingsForm";
import { getSettings } from "@/lib/settings";

export default async function SettingsPage() {
  return <SettingsForm initial={await getSettings()} />;
}
