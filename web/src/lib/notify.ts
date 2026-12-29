import { getState } from "./store";

export async function requestNotifications(): Promise<boolean> {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission()) === "granted";
}

export function notify(title: string, body: string) {
  if (!getState().settings.notifications) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, icon: import.meta.env.BASE_URL + "favicon.svg" });
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}
