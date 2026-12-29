import { expect, test } from './app';

const COMMANDS = [
  { name: 'First', command: 'echo one' },
  { name: 'Second', command: 'echo two' },
];

test('saves an edited command and shows the result', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await app.button('Save').click();

  await expect(app.button('Save')).toBeHidden();
  await expect(app.text).toHaveText('echo changed');
  const [first, second] = await app.commands();
  expect(first).toMatchObject({ name: 'First', command: 'echo changed' });
  expect(second.command).toBe('echo two');
});

test('the shortcut saves without leaving the editor', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await page.keyboard.press('Meta+s');
  await expect(app.button('Save')).toBeHidden();

  await page.keyboard.type(' again');
  await expect(app.text).toHaveText('echo changed again');
});

test('cancelling restores the saved command', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await app.button('Cancel').click();

  await expect(app.text).toHaveText('echo one');
  expect(await app.calls('update_command')).toEqual([]);
});

test('keeps the changes if saving fails', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await app.fail('update_command');
  await app.button('Save').click();

  await expect(app.notifications).toContainText('could not be saved');
  await expect(app.text).toHaveText('echo changed');

  await app.fail('update_command', false);
  await app.button('Save').click();
  await expect(app.button('Save')).toBeHidden();
  await expect(app.notifications).toHaveCount(0);
  expect((await app.commands())[0].command).toBe('echo changed');
});

test('saves the name without saving the edited command', async ({
  app,
  page,
}) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');
  await page.getByTitle('Edit name').click();
  await page.keyboard.type('Renamed');
  await page.keyboard.press('Enter');

  await expect(app.card('Renamed')).toBeVisible();
  await expect(app.button('Save')).toBeVisible();
  expect((await app.commands())[0]).toMatchObject({
    name: 'Renamed',
    command: 'echo one',
  });
});

test('a command that cannot be saved does not undo a new name', async ({
  app,
  page,
}) => {
  await app.open({ commands: COMMANDS });
  await app.pause('update_command');
  await app.select('First');
  await app.edit('echo @{');
  await page.getByTitle('Edit name').click();
  await page.keyboard.type('Renamed');
  // Clicking save also saves the name, since the field loses focus
  await app.button('Save').click();
  await app.pause('update_command', false);

  await expect(app.notifications).toContainText('could not be saved');
  await expect(app.card('Renamed')).toBeVisible();
  expect((await app.commands())[0]).toMatchObject({
    name: 'Renamed',
    command: 'echo one',
  });
});

test('quick changes do not undo each other', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.pause('update_command');
  await app.select('First');
  for (const [field, text] of [
    ['name', 'Renamed'],
    ['note', 'A note'],
    ['tag', 'a/b'],
  ]) {
    await page.getByTitle(`Edit ${field}`).click();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  }
  await app.pause('update_command', false);

  const expected = { name: 'Renamed', note: 'A note', tag: 'a/b' };
  await expect
    .poll(async () => (await app.commands())[0])
    .toMatchObject({ ...expected, command: 'echo one' });
  await expect(app.card('Renamed')).toContainText('A note');
});

test('asks before discarding changes for another command', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('First');
  await app.edit('echo changed');

  await app.card('Second').getByRole('button').first().click();
  await app.button('Keep editing').click();
  await expect(app.text).toHaveText('echo changed');

  await app.card('Second').getByRole('button').first().click();
  await app.button('Discard').click();
  await expect(app.text).toHaveText('echo two');
  expect(await app.calls('update_command')).toEqual([]);
});

test('formats scripts when saving if this is enabled', async ({ app }) => {
  await app.open({ commands: COMMANDS, config: { format_on_save: true } });
  await app.select('First');
  await app.edit('echo a\necho b');
  await app.button('Save').click();
  await expect(app.text).toContainText('# formatted');

  // A script which cannot be formatted is still saved
  await app.fail('format_script');
  await app.edit('echo c\necho d');
  await app.button('Save').click();
  await expect(app.notifications).toContainText('Saved without formatting');
  expect((await app.commands())[0].command).toBe('echo c\necho d');
});
