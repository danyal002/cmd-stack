import { expect, test } from './app';

const COMMANDS = [
  {
    name: 'Deploy',
    command: 'echo deploy',
    tag: 'docker/deploy',
    note: 'Note',
    favourite: true,
  },
  { name: 'Status', command: 'git status', tag: 'git' },
  { name: 'Issues', command: 'gh issue list', tag: 'github', favourite: true },
  { name: 'Script', command: 'echo a\necho b' },
];

test('adds a command using only the keyboard', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.openAddDialog();
  await page.keyboard.type('ls -la');
  await page.keyboard.press('Tab');
  await page.keyboard.type('List');
  await page.keyboard.press('Meta+Enter');

  await expect(app.dialog).toBeHidden();
  await expect(page.getByTitle('Edit name')).toHaveText('List');
  expect((await app.commands()).at(-1)).toMatchObject({
    name: 'List',
    command: 'ls -la',
    favourite: false,
  });
});

test('keeps a new command if it cannot be added', async ({ app, page }) => {
  await app.open();
  await app.fail('add_command');
  await app.openAddDialog();
  await expect(app.button('Add')).toBeDisabled();
  await page.keyboard.type('ls -la');
  await page.keyboard.press('Meta+Enter');

  await expect(app.notifications).toContainText('could not be added');
  await expect(app.text).toHaveText('ls -la');
});

test('asks before discarding a new command', async ({ app, page }) => {
  await app.open();
  await app.openAddDialog();
  await page.keyboard.press('Escape');
  await expect(app.dialog).toHaveCount(0);

  await app.openAddDialog();
  await page.keyboard.type('ls');
  await page.keyboard.press('Escape');
  await app.button('Keep editing').click();
  await expect(app.text).toHaveText('ls');
});

test('suggests tags, and prefers the case of existing ones', async ({
  app,
  page,
}) => {
  await app.open({ commands: COMMANDS });
  await app.openAddDialog();
  const tag = app.dialog.getByLabel('Tag');
  await tag.click();
  await page.keyboard.type('doc');
  await expect(page.getByRole('option')).toHaveText([
    'docker',
    'docker/deploy',
  ]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(tag).toHaveValue('docker/deploy');

  await tag.fill('GIT');
  await page.keyboard.press('Enter');
  await expect(tag).toHaveValue('git');
});

test('duplicates a command', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Deploy');
  await app.chooseFromMenu('Duplicate');

  await expect(page.getByTitle('Edit name')).toHaveText('Deploy copy');
  expect((await app.commands()).at(-1)).toMatchObject({
    command: 'echo deploy',
    tag: 'docker/deploy',
    note: 'Note',
    favourite: false,
  });
});

test('restores a deleted command exactly', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  const [before] = await app.commands();
  await app.select('Deploy');
  await app.chooseFromMenu('Delete');
  await expect(app.card('Deploy')).toBeHidden();
  await expect(page.getByText('Select a command')).toBeVisible();

  await app.button('Undo').click();
  await expect(page.getByTitle('Edit name')).toHaveText('Deploy');
  expect((await app.commands()).at(-1)).toEqual(before);
});

test('asks before deleting a command with unsaved changes', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Deploy');
  await app.edit('echo changed');
  await app.chooseFromMenu('Delete');
  await app.button('Keep editing').click();
  expect(await app.calls('delete_command')).toEqual([]);

  await app.chooseFromMenu('Delete');
  await app.button('Discard').click();
  await expect(app.card('Deploy')).toBeHidden();
});

test('undoing does not interrupt editing another command', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Deploy');
  await app.chooseFromMenu('Delete');
  await app.select('Status');
  await app.edit('git diff');
  await app.button('Undo').click();

  await expect(app.card('Deploy')).toBeVisible();
  await expect(app.text).toHaveText('git diff');
});

test('filters by tag, scripts and favourites', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  const cards = page.locator('div.group');
  await expect(cards).toHaveCount(4);

  // `github` is not inside of `git`
  await page.getByRole('navigation').getByText('git', { exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(app.card('Status')).toBeVisible();

  await app.button(/^Your stack/).click();
  await app.button('Scripts').click();
  await expect(cards).toHaveCount(1);
  await expect(app.card('Script')).toBeVisible();

  await page.getByRole('button', { name: 'Favourites' }).click();
  await expect(page.getByText('No commands found')).toBeVisible();
  await app.button('Clear filters').click();
  await expect(cards).toHaveCount(4);
});

test('searches using the shortcut', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await page.keyboard.press('Meta+k');
  await page.keyboard.type('issue');
  await expect(page.locator('div.group')).toHaveCount(1);
  await app.button('Clear search').click();
  await expect(page.locator('div.group')).toHaveCount(4);
});
