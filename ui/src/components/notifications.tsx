import {
  Notification,
  removeNotification,
  useNotifications,
} from '@/lib/notifications';
import * as Toast from '@radix-ui/react-toast';
import { CircleAlert, Info, X } from 'lucide-react';

const ANIMATION_MS = 150;
/** Allows more time to decide */
const ACTION_DURATION_MS = 10_000;

export function Notifications() {
  const notifications = useNotifications();

  return (
    <Toast.Provider duration={5000}>
      {notifications.map((notification) => (
        <NotificationItem key={notification.id} {...notification} />
      ))}
      <Toast.Viewport className="pointer-events-none fixed right-0 bottom-0 z-100 flex max-h-screen w-full max-w-sm flex-col items-end gap-2 p-4 outline-hidden" />
    </Toast.Provider>
  );
}

function NotificationItem({
  id,
  type,
  title,
  description,
  action,
}: Notification) {
  const isError = type === 'error';
  return (
    <Toast.Root
      type={isError ? 'foreground' : 'background'}
      duration={isError ? Infinity : action ? ACTION_DURATION_MS : undefined}
      onOpenChange={(open) => {
        // Wait for the closing animation
        if (!open) setTimeout(() => removeNotification(id), ANIMATION_MS);
      }}
      className="pointer-events-auto flex max-w-full items-start gap-2.5 rounded-lg border bg-popover py-2.5 pr-2 pl-3 text-sm text-popover-foreground shadow-lg duration-150 data-[state=closed]:animate-out data-[state=closed]:fill-mode-forwards data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-2"
    >
      {isError ? (
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-500" />
      ) : (
        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0">
        <Toast.Title className="font-medium">{title}</Toast.Title>
        {description && (
          <Toast.Description className="mt-0.5 max-h-40 overflow-y-auto text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground">
            {description}
          </Toast.Description>
        )}
      </div>
      {action && (
        <Toast.Action
          altText={action.label}
          onClick={action.onClick}
          className="ml-2 shrink-0 cursor-pointer self-center rounded-sm border px-2 py-1 text-xs font-medium hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          {action.label}
        </Toast.Action>
      )}
      <Toast.Close className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden">
        <X className="size-4" />
        <span className="sr-only">Close</span>
      </Toast.Close>
    </Toast.Root>
  );
}
