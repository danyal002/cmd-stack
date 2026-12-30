import { MainCommandPage } from '@/components/command';
import { Notifications } from './components/notifications';
import { QuitDialog } from './components/quit-dialog';
import { SetupDialog } from './components/setup-dialog';
import { useCommands } from './use-command';

export default function CommandPage() {
  const [commands, _] = useCommands();

  const defaultLayout = undefined;
  const defaultCollapsed = undefined;

  return (
    <>
      <div className="hidden flex-col md:flex select-none">
        <MainCommandPage
          commands={commands ? commands : []}
          defaultLayout={defaultLayout}
          defaultCollapsed={defaultCollapsed}
          navCollapsedSize={50}
        />
        <SetupDialog />
        <QuitDialog />
        <Notifications />
      </div>
    </>
  );
}
