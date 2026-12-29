import { atom, getDefaultStore, useAtomValue } from 'jotai';

export interface Notification {
  id: number;
  type: 'error' | 'notice';
  title: string;
  description?: string;
  action?: NotificationAction;
}

interface NotificationAction {
  label: string;
  onClick: () => void;
}

export const SETTINGS_ERROR = 'Your settings could not be saved';

const MAX_NOTIFICATIONS = 3;

const notificationsAtom = atom<Notification[]>([]);
const store = getDefaultStore();
let nextId = 0;

export function useNotifications() {
  return useAtomValue(notificationsAtom);
}

function show(notification: Omit<Notification, 'id'>) {
  store.set(notificationsAtom, (current) => [
    // Do not repeat the same problem if the user tries again. Each action is different though
    ...current
      .filter(({ title, action }) => action || title !== notification.title)
      .slice(1 - MAX_NOTIFICATIONS),
    { ...notification, id: nextId++ },
  ]);
}

export function removeNotification(id: number) {
  store.set(notificationsAtom, (current) =>
    current.filter((notification) => notification.id !== id),
  );
}

/** Shows an error until the user closes it, or until `clearError` is called with its title */
export function showError(title: string, error: unknown) {
  console.error(error);
  show({ type: 'error', title, description: String(error) });
}

/** Removes an error which no longer applies, ex. since trying again succeeded */
export function clearError(title: string) {
  store.set(notificationsAtom, (current) =>
    current.filter((notification) => notification.title !== title),
  );
}

/** Shows something which the user cannot already see for a few seconds */
export function showNotice(
  title: string,
  description?: string,
  action?: NotificationAction,
) {
  show({ type: 'notice', title, description, action });
}
