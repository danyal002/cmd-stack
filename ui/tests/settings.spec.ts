import { expect, test } from './app';

test('asks which apps to use on the first start', async ({ app, page }) => {
  await app.open({
    config: { default_terminal: null, default_editor: null },
  });
  await expect(app.dialog).toContainText('Which terminal do you use?');
  await expect(app.dialog).toContainText('What’s your favourite editor?');
  // The editor of git is suggested
  await expect(page.getByLabel('Nova')).toBeChecked();
  await page.getByLabel('Terminal', { exact: true }).check();
  await app.button('Continue').click();

  await expect(app.dialog).toHaveCount(0);
  expect(await app.get('config')).toMatchObject({
    default_terminal: 'Terminal',
    default_editor: '/Applications/Nova.app',
  });
});

test('opens from the menu bar, but not over another dialog', async ({
  app,
  page,
}) => {
  await app.open();
  const openFromMenuBar = () =>
    page.evaluate(() => window.backend.emit('open-settings'));

  await app.openAddDialog();
  await openFromMenuBar();
  await expect(app.dialog).toHaveCount(1);
  await expect(page.getByText('Appearance')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(app.dialog).toHaveCount(0);

  await openFromMenuBar();
  await expect(page.getByText('Appearance')).toBeVisible();
});

test('changes the settings', async ({ app, page }) => {
  await app.open();
  await app.button('Settings').click();
  const formatOnSave = page.getByRole('switch', { name: 'When saving' });
  await formatOnSave.click();
  await expect(formatOnSave).toBeChecked();
  await page.getByText('Dark', { exact: true }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await app.button(/^Terminal/).click();
  await page.getByRole('menuitem', { name: 'Ghostty' }).click();
  await expect(app.button(/^Terminal/)).toHaveText('Ghostty');

  expect(await app.get('config')).toMatchObject({
    format_on_save: true,
    application_theme: 'Dark',
    default_terminal: 'Ghostty',
  });
});

test('a setting which cannot be saved does not change', async ({
  app,
  page,
}) => {
  await app.open();
  await app.button('Settings').click();
  await app.fail('write_config');
  const formatOnSave = page.getByRole('switch', { name: 'When saving' });
  await formatOnSave.click();

  await expect(app.notifications).toContainText('could not be saved');
  await expect(formatOnSave).not.toBeChecked();
});
