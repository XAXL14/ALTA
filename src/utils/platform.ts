export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function sendNativeNotification(title: string, body: string): Promise<void> {
  if (isTauri()) {
    try {
      const {
        isPermissionGranted,
        requestPermission,
        sendNotification
      } = await import('@tauri-apps/plugin-notification');

      let granted = await isPermissionGranted();
      if (!granted) {
        const permission = await requestPermission();
        granted = permission === 'granted';
      }
      if (granted) {
        sendNotification({ title, body });
      }
    } catch {
      // Fallback safely if notification plugin is unavailable
    }
    return;
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    } catch {
      // Ignore web notification restrictions
    }
  }
}
