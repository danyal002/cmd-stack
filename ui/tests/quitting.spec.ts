import { expect, test } from './app';

const COMMANDS = [
  { name: 'First', command: 'echo one' },
  { name: 'Second', command: 'echo two' },
];

test('asks before quitting with unsaved changes', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await expect
    .poll(() => app.get('unsavedChanges'))
    .toEqual({ 1: 'echo changed' });

  await app.emit('quit-requested');
  await expect(app.dialog).toContainText('Quit without saving?');
  await expect(app.dialog).toContainText('First');
  await app.button('Keep editing').click();
  await expect(app.text).toHaveText('echo changed');
  expect(await app.get('hasQuit')).toBe(false);

  await app.emit('quit-requested');
  await app.button('Quit').click();
  await expect.poll(() => app.get('hasQuit')).toBe(true);
});

test('includes changes from another editor', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Second');
  await app.button('Open in Zed').click();
  await expect(app.notifications).toBeVisible();
  await app.select('First');
  await app.saveInEditor(2, 'echo from zed');
  await app.emit('quit-requested');

  await expect(app.dialog).toContainText('Second');
});

test('quits if the changes are the same as what is saved', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.emit('quit-requested');
  await expect.poll(() => app.get('hasQuit')).toBe(true);
});

test('restores changes from when the app stopped', async ({ app }) => {
  await app.open({
    commands: COMMANDS,
    recovered: { 1: 'echo recovered', 2: 'echo two', 99: 'deleted' },
  });
  const mark = (name: string) =>
    app.card(name).getByLabel('Has unsaved changes');
  await expect(mark('First')).toBeVisible();
  await expect(mark('Second')).toBeHidden();

  await app.select('First');
  await expect(app.text).toHaveText('echo recovered');
  await app.button('Save').click();
  await expect(mark('First')).toBeHidden();
  expect((await app.commands())[0].command).toBe('echo recovered');
});
