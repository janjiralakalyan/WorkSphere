export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotifPermission> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      showBrowserNotification({
        title: 'WorkSphere Live Alerts Enabled',
        body: 'You will now receive free real-time notifications for work status updates and reminders.',
        link: '/notifications',
        tag: 'worksphere-enabled',
      });
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification(options: {
  title: string;
  body: string;
  link?: string | null;
  tag?: string;
}) {
  if (!isBrowserNotificationSupported() || Notification.permission !== 'granted') return;
  try {
    const notif = new Notification(options.title, {
      body: options.body,
      icon: '/student-forge-logo.png',
      badge: '/student-forge-logo.png',
      tag: options.tag,
    });
    notif.onclick = () => {
      window.focus();
      if (options.link) {
        window.location.assign(options.link);
      }
      notif.close();
    };
  } catch {
    // Ignore environments that restrict Notification constructor (e.g. certain mobile webviews)
  }
}
