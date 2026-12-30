import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DiscardDialogProps {
  open: boolean;
  title?: string;
  description?: string;
  discardLabel?: string;
  onCancel: () => void;
  onDiscard: () => void;
}

export function DiscardDialog({
  open,
  title = 'Discard your changes?',
  description = 'You have changes which have not been saved.',
  discardLabel = 'Discard',
  onCancel,
  onDiscard,
}: DiscardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Keep editing
          </Button>
          <Button type="button" variant="destructive" onClick={onDiscard}>
            {discardLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
