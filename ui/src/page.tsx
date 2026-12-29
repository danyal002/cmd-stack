import { MainCommandPage } from '@/components/command';
import { ChooseTerminalDialog } from './components/choose-terminal-dialog';
import { Notifications } from './components/notifications';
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
        <ChooseTerminalDialog />
        <Notifications />
      </div>
    </>
  );
}
