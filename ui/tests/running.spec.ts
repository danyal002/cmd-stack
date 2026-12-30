import { expect, test } from './app';

const COMMANDS = [
  { name: 'Remove', command: 'rm ?{path=old} && echo ?{path}' },
  { name: 'Broken', command: 'echo ?{' },
  { name: 'Shell', command: '#!/bin/bash\ncd a\nls' },
  { name: 'Python', command: '#!/usr/bin/env python3\nprint(1)' },
];
const RUN = 'Run in Terminal';

test('fills in the parameters', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Remove');
  await expect(app.text).toHaveText('rm old && echo old');

  await page.getByLabel('path').fill('new');
  await expect(app.text).toHaveText('rm new && echo new');
  await app.button(RUN).click();
  await app.button('Copy').click();
  await expect.poll(() => app.calls('execute_in_terminal')).toHaveLength(1);

  const [call] = await app.calls('execute_in_terminal');
  expect(call).toMatchObject({ command: 'rm new && echo new', shell: 'New' });
  expect(await app.get('copied')).toBe('rm new && echo new');
});

test('lets the user choose an option', async ({ app, page }) => {
  await app.open({
    commands: [{ name: 'Up', command: 'up ?{flag=@choice[-a,,-b]} ?{flag}' }],
  });
  await app.select('Up');
  await expect(app.text).toHaveText('up -a -a');

  const choose = async (option: string) => {
    await app.button(/^flag/).click();
    await page.getByRole('menuitem', { name: option, exact: true }).click();
  };
  await choose('-b');
  await expect(app.text).toHaveText('up -b -b');
  await choose('(nothing)');
  await expect(app.button(/^flag/)).toContainText('(nothing)');
  await app.button(RUN).click();
  const [call] = await app.calls('execute_in_terminal');
  expect(call.command).toBe('up  ');
});

test('keeps the time up to date, unless the command is changed', async ({
  app,
  page,
}) => {
  await app.open({
    commands: [{ name: 'Time', command: 'echo ?{@unix} ?{app=web}' }],
  });
  await app.select('Time');
  await expect(app.text).toHaveText('echo 1 web');
  await page.getByLabel('app').fill('api');
  const setTime = (time: string) =>
    page.evaluate((time) => {
      window.backend.time = time;
    }, time);

  await setTime('2');
  await expect(app.text).toHaveText('echo 2 api');
  await app.button(RUN).click();
  const [call] = await app.calls('execute_in_terminal');
  expect(call.command).toBe('echo 2 api');

  // Single commands can be changed before running them. The cursor is before ` api`
  await app.text.click();
  await page.keyboard.press('Meta+ArrowRight');
  for (let i = 0; i < ' api'.length; i++)
    await page.keyboard.press('ArrowLeft');
  await setTime('3');
  await expect(app.text).toHaveText('echo 3 api');
  await page.keyboard.type('!');
  await expect(app.text).toHaveText('echo 3! api');

  await setTime('4');
  await page.waitForTimeout(1500);
  await expect(app.text).toHaveText('echo 3! api');
});

test('uses another port if it is not free anymore', async ({ app, page }) => {
  await app.open({
    commands: [{ name: 'Serve', command: 'serve ?{@port}' }],
  });
  await app.select('Serve');
  await expect(app.text).toHaveText('serve 3000');
  await app.button(RUN).click();
  await expect.poll(() => app.calls('execute_in_terminal')).toHaveLength(1);

  await page.evaluate(() => {
    window.backend.port = '3001';
  });
  await app.button(RUN).click();
  await expect(app.notifications).toContainText('Used another port');
  await expect(app.text).toHaveText('serve 3001');
  const commands = await app.calls('execute_in_terminal');
  expect(commands.map((c) => c.command)).toEqual(['serve 3000', 'serve 3001']);
});

test('clicking a value selects its parameter', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Shell');
  await app.edit('echo ?{app=web}\necho ?{app}');
  await app.button('Save').click();
  await app.text.getByText('web').last().click();
  await expect(page.getByLabel('app')).toBeFocused();

  // The cursor is placed on the same parameter in the editor
  await app.text.getByText('web').last().dblclick();
  await expect(app.button(/^Edit/)).toHaveClass(/shadow/);
  await page.keyboard.type('X');
  await expect(app.text).toContainText('echo ?{app=web}echo X');
});

test('never runs or copies the previous value', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Remove');
  await expect(app.text).toHaveText('rm old && echo old');

  await app.pause('replace_parameters');
  await page.getByLabel('path').fill('new');
  await app.button(RUN).click();
  await app.button('Copy').click();
  expect(await app.calls('execute_in_terminal')).toEqual([]);
  expect(await app.get('copied')).toBeNull();

  await app.pause('replace_parameters', false);
  await expect(app.text).toHaveText('rm new && echo new');
  await app.button(RUN).click();
  const [call] = await app.calls('execute_in_terminal');
  expect(call.command).toBe('rm new && echo new');
});

test('keeps the values after changing the favourite', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Remove');
  await page.getByLabel('path').fill('new');
  const star = app.card('Remove').getByRole('button', { name: 'Favourite' });
  await star.click();

  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('path')).toHaveValue('new');
});

test('cannot run a command with invalid parameters', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Broken');

  await expect(app.details).toContainText('Missing }');
  await expect(app.button(RUN)).toBeDisabled();
  await expect(app.button('Copy')).toBeDisabled();
});

test('only shell scripts can run in the current shell', async ({
  app,
  page,
}) => {
  await app.open({ commands: COMMANDS });
  await app.select('Python');
  await expect(app.button(RUN)).toBeVisible();
  await expect(app.button('More ways to run')).toBeHidden();

  await app.select('Shell');
  await app.button('More ways to run').click();
  await page.getByRole('menuitem', { name: 'Run in current shell' }).click();
  const [call] = await app.calls('execute_in_terminal');
  expect(call).toMatchObject({ name: 'Shell', shell: 'Current' });
});

test('an error stays until running succeeds', async ({ app, page }) => {
  await page.clock.install();
  await app.open({ commands: COMMANDS });
  await app.select('Shell');
  await app.fail('execute_in_terminal');
  await app.button(RUN).click();
  await app.button(RUN).click();
  await expect(app.notifications).toHaveCount(1);
  await page.clock.runFor('01:00');
  await expect(app.notifications).toContainText('execute_in_terminal failed');

  await app.fail('execute_in_terminal', false);
  await app.button(RUN).click();
  await expect(app.notifications).toHaveCount(0);
});

test('shows whether copying succeeded', async ({ app }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Shell');
  await app.button('Copy').click();
  await expect(app.details.getByRole('status')).toHaveText('Copied');

  await app.fail('clipboard');
  await app.button('Copy').click();
  await expect(app.notifications).toContainText('could not be copied');
});
