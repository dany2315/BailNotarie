import { getTeamNotificationSettings } from "@/lib/actions/team-notifications";
import { TeamSettingsPageClient } from "@/components/notifications/team-settings-page-client";

/** Réglages des alertes : les notifications elles-mêmes sont dans la cloche de l'en-tête. */
export default async function NotificationSettingsPage() {
  const settings = await getTeamNotificationSettings();
  return <TeamSettingsPageClient initial={settings} />;
}
