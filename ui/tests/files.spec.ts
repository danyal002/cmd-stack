import { Page } from '@playwright/test';
import { expect, test } from './app';

/** Drops a file on the first visible element that matches */
function drop(page: Page, selector: string, name: string, bytes: number[]) {
  return page.evaluate(
    ([selector, name, bytes]) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([Uint8Array.from(bytes)], name));
      const target = [...document.querySelectorAll<HTMLElement>(selector)].find(
        (element) => element.offsetParent,
      )!;
      const { x, y } = target.getBoundingClientRect();
      for (const type of ['dragover', 'drop']) {
        target.dispatchEvent(
          new DragEvent(type, {
            ...{ dataTransfer, bubbles: true, cancelable: true },
            ...{ clientX: x + 50, clientY: y + 10 },
          }),
        );
      }
    },
    [selector, name, bytes] as const,
  );
}

const bytes = (text: string) => [...Buffer.from(text)];

test('dropping a file adds a script', async ({ app, page }) => {
  await app.open();
  await drop(page, 'nav', 'back-up.sh', bytes('echo é\r\nls\r\n'));
  await expect(app.dialog.getByLabel('Name')).toHaveValue('back-up');
  await page.keyboard.press('Meta+Enter');

  await expect(app.dialog).toBeHidden();
  const [command] = await app.commands();
  expect(command).toMatchObject({ name: 'back-up', command: 'echo é\nls' });
});

test('a file is not added to the command which is shown', async ({
  app,
  page,
}) => {
  await app.open({ commands: [{ name: 'Single', command: 'echo safe' }] });
  await app.select('Single');
  await expect(app.text).toHaveText('echo safe');
  await drop(page, '.cm-content', 'a.sh', bytes('rm x\nls'));

  await expect(app.dialog.getByLabel('Name')).toHaveValue('a');
  await app.button('Cancel').click();
  await app.button('Discard').click();
  await expect(app.text).toHaveText('echo safe');
});

test('a file does not replace what was typed', async ({ app, page }) => {
  await app.open();
  await app.openAddDialog();
  await page.keyboard.type('ls');
  await drop(page, 'nav', 'a.sh', bytes('echo a'));

  await expect(app.notifications).toContainText('The file was not opened');
  await expect(app.text).toHaveText('ls');
});

for (const [name, content, reason] of [
  ['binary', [97, 0, 98], 'not a text file'],
  ['invalid', [0xff, 0xfe, 0x7a], 'not a text file'],
  ['empty', [], 'empty'],
] as const) {
  test(`does not open an ${name} file`, async ({ app, page }) => {
    await app.open();
    await drop(page, 'nav', name, [...content]);
    await expect(app.notifications).toContainText(reason);
    await expect(app.dialog).toHaveCount(0);
  });
}

test('saves a script with its parameters filled in', async ({ app, page }) => {
  await app.open({
    commands: [{ name: 'Deploy', command: 'echo a\necho ?{app=web}' }],
  });
  await app.select('Deploy');
  await page.getByLabel('app').fill('api');
  await expect(app.text).toContainText('echo api');
  await app.chooseFromMenu('Save to file');

  await expect(app.notifications).toContainText('/Users/me/script.sh');
  expect(await app.calls('save_script')).toEqual([
    { script: 'echo a\necho api', name: 'Deploy' },
  ]);
});
