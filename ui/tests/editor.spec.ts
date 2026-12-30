import { Locator } from '@playwright/test';
import { expect, test } from './app';

const SCRIPT = ['#!/bin/bash']
  .concat(Array.from({ length: 5000 }, (_, i) => `echo "step ${i}" # comment`))
  .join('\n');
const COMMANDS = [
  { name: 'Long', command: SCRIPT },
  { name: 'Short', command: 'echo one' },
];

test('tab leaves a single command and indents a script', async ({
  app,
  page,
}) => {
  await app.open();
  await app.openAddDialog();
  await page.keyboard.type('ls');
  await page.keyboard.press('Tab');
  await expect(app.dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(app.text).toBeFocused();

  await app.replaceText('ls\npwd');
  await page.keyboard.press('Tab');
  await expect(app.text.locator('.cm-line')).toHaveText(['ls', '  pwd'], {
    useInnerText: true,
  });
});

test('highlights a long script without delay', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Long');
  await expect(app.text).toContainText('step 1');

  const delay = await page.evaluate(async () => {
    const scroller = [...document.querySelectorAll('.cm-scroller')].find(
      (e) => (e as HTMLElement).offsetParent,
    )!;
    const start = performance.now();
    scroller.scrollTop = scroller.scrollHeight;
    const isHighlighted = () => {
      const line = [...scroller.querySelectorAll('.cm-line')].at(-1);
      return (
        line?.textContent?.includes('step 4999') &&
        line.querySelector('.cm-syntax-comment')
      );
    };
    while (!isHighlighted() && performance.now() - start < 3000) {
      await new Promise(requestAnimationFrame);
    }
    return performance.now() - start;
  });
  // It takes about 20 ms, or 500 ms if it is left to CodeMirror
  expect(delay).toBeLessThan(300);
});

test('expanding keeps the cursor and the changes', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Short');
  await app.edit('echo two');
  await app.button('Expand').click();
  await expect(page.getByPlaceholder('Search')).toBeAttached();
  const box = (await app.details.boundingBox())!;
  expect(box.width).toBeGreaterThan(1200);
  await page.keyboard.type(' three');
  await expect(app.text).toHaveText('echo two three');

  await expect(async () => {
    // Just after typing, this only cancels the search for suggestions
    await page.keyboard.press('Escape');
    await expect(app.button('Expand')).toBeVisible({ timeout: 200 });
  }).toPass();
  await page.keyboard.type(' four');
  await expect(app.text).toHaveText('echo two three four');
});

test('remembers whether to wrap lines', async ({ app, page }) => {
  await app.open({ commands: COMMANDS });
  await app.select('Short');
  await expect(app.text).toHaveClass(/cm-lineWrapping/);
  await app.button('Wrap long lines').click();
  await expect(app.text).not.toHaveClass(/cm-lineWrapping/);

  await page.reload();
  await app.select('Short');
  await expect(app.text).not.toHaveClass(/cm-lineWrapping/);
});

test('suggests names and types of parameters', async ({ app, page }) => {
  await app.open();
  await app.openAddDialog();
  await page.keyboard.type('ls ?{');
  const options = page.locator('.cm-tooltip-autocomplete li');
  for (const name of ['name=value', '@int[min,max]', '@string[min,max]']) {
    await expect(options.filter({ hasText: name })).toBeVisible();
  }
  await page.keyboard.type('@uu');
  await expect(options).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(app.text).toHaveText('ls ?{@uuid}');
});

test('keeps suggestions inside of the dialog', async ({ app, page }) => {
  await app.open();
  await app.openAddDialog();
  await app.replaceText(`ls ${'a'.repeat(60)} ?{`);
  await page.keyboard.press('Control+Space');

  // The dialog hides anything outside of it
  const list = page.locator('.cm-tooltip-autocomplete');
  await expect(list).toBeVisible();
  const right = async (element: Locator) => {
    const { x, width } = (await element.boundingBox())!;
    return x + width;
  };
  expect(await right(list)).toBeLessThanOrEqual(await right(app.dialog));
});

test.describe('in another editor', () => {
  const ID = 2;

  test('changes appear as unsaved changes', async ({ app }) => {
    await app.open({ commands: COMMANDS });
    await app.select('Short');
    await app.button('Open in Zed').click();
    await expect(app.notifications).toContainText('Opened in Zed');
    expect(await app.get('editorFiles')).toEqual({ [ID]: 'echo one' });

    await app.saveInEditor(ID, 'echo from zed');
    await expect(app.text).toHaveText('echo from zed');
    expect(await app.calls('update_command')).toEqual([]);
    await app.button('Save').click();
    await expect(app.button('Save')).toBeHidden();
    expect((await app.commands())[1].command).toBe('echo from zed');
  });

  test('finds changes from while another command was open', async ({ app }) => {
    await app.open({ commands: COMMANDS });
    await app.select('Short');
    await app.button('Open in Zed').click();
    await expect(app.notifications).toBeVisible();
    await app.select('Long');
    await app.saveInEditor(ID, 'echo from zed');

    await app.select('Short');
    await expect(app.text).toHaveText('echo from zed');
    await expect(app.button('Save')).toBeVisible();
  });

  test('marks commands with changes which are not selected', async ({
    app,
  }) => {
    await app.open({ commands: COMMANDS });
    await app.select('Short');
    await app.button('Open in Zed').click();
    await expect(app.notifications).toBeVisible();
    await app.select('Long');
    const mark = app.card('Short').getByLabel('Has unsaved changes');
    await expect(mark).toBeHidden();
    await app.saveInEditor(ID, 'echo from zed');
    await expect(mark).toBeVisible();
    await expect
      .poll(() => app.get('unsavedChanges'))
      .toEqual({ [ID]: 'echo from zed' });

    await app.select('Short');
    await app.button('Save').click();
    await expect(mark).toBeHidden();
    await expect.poll(() => app.get('unsavedChanges')).toEqual({});
  });

  test('changes made here can be restored', async ({ app }) => {
    await app.open({ commands: COMMANDS });
    await app.select('Short');
    await app.button('Open in Zed').click();
    await expect(app.notifications).toBeVisible();
    await app.edit('echo typed here');
    await app.saveInEditor(ID, 'echo from zed');
    await expect(app.text).toHaveText('echo from zed');

    await app.button('Undo').click();
    await expect(app.text).toHaveText('echo typed here');
  });
});
