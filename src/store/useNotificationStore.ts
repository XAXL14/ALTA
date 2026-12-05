import { create } from 'zustand';

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: 'info' | 'warning' | 'success' | 'holiday';
  createdAt: string;
  read: boolean;
}

interface NotificationStoreState {
  items: NotificationItem[];
  pushNotification: (n: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => void;
  markAllRead: () => void;
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationStoreState>((set) => ({
  items: [],

  pushNotification: (n) =>
    set((s) => {
      if (s.items.some((x) => x.title === n.title && x.body === n.body)) return s;
      const entry: NotificationItem = {
        ...n,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        read: false
      };
      return { items: [entry, ...s.items].slice(0, 30) };
    }),

  markAllRead: () =>
    set((s) => ({
      items: s.items.map((item) => ({ ...item, read: true }))
    })),

  clearAll: () => set({ items: [] })
}));
