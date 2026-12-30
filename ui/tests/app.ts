import { test as base, expect, Locator, Page } from '@playwright/test';
import { BackendOptions, FakeCommand, installBackend } from './backend';

export { expect };

/** The app, with shortcuts for what most tests need */
export class App {
  /** The details of the selected command */
  readonly details: Locator;
  readonly dialog: Locator;
  readonly notifications: Locator;

  constructor(readonly page: Page) {
    this.details = page.locator('.script-editor').first();
    this.dialog = page.getByRole('dialog');
    this.notifications = page.locator('ol > li[data-state=open]');
  }

  async open(options: Partial<BackendOptions> = {}) {
    await this.page.addInitScript(installBackend, {
      commands: [],
      config: {},
      recovered: {},
      ...options,
    });
    await this.page.goto('/');
    // Not a role, since the app is hidden from those while a dialog is open
    await expect(this.page.getByText('Your stack')).toBeVisible();
    // The app listens to the menu bar and to shortcuts at the same time
    await expect
      .poll(() => this.calls('plugin:event|listen'))
      .not.toHaveLength(0);
  }

  button(name: string | RegExp): Locator {
    return this.page.getByRole('button', {
      name,
      exact: typeof name === 'string',
    });
  }

  async openAddDialog() {
    await this.page.keyboard.press('Meta+n');
    await expect(this.text).toBeFocused();
  }

  /** A command in the list */
  card(name: string): Locator {
    return this.page
      .locator('div.group')
      .filter({ has: this.page.getByText(name, { exact: true }) });
  }

  async select(name: string) {
    await this.card(name).getByRole('button').first().click();
    await expect(this.details).toBeVisible();
  }

  /** The visible editor or result. The last one is in the dialog if it is open */
  get text(): Locator {
    return this.page.locator('.cm-content:visible').last();
  }

  /** Replaces the text of the visible editor */
  async replaceText(text: string) {
    await this.text.click();
    await this.page.keyboard.press('Meta+a');
    await this.page.keyboard.insertText(text);
  }

  async edit(text: string) {
    // The accessible name also says whether there are unsaved changes
    await this.button(/^Edit/).click();
    await this.replaceText(text);
    await expect(this.button('Save')).toBeVisible();
  }

  async chooseFromMenu(item: string) {
    await this.button('More actions').click();
    await this.page.getByRole('menuitem', { name: item }).click();
  }

  /** Makes a function of the backend fail, until this is called with false */
  fail(name: string, isFailing = true): Promise<void> {
    return this.toggle('failing', name, isFailing);
  }

  /** Makes a function of the backend wait, until this is called with false */
  pause(name: string, isPaused = true): Promise<void> {
    return this.toggle('paused', name, isPaused);
  }

  private toggle(key: 'failing' | 'paused', name: string, isOn: boolean) {
    return this.page.evaluate(
      ([key, name, isOn]) => {
        if (isOn) window.backend[key].add(name);
        else window.backend[key].delete(name);
      },
      [key, name, isOn] as const,
    );
  }

  /** The arguments of each call to a function of the backend */
  calls(name: string): Promise<any[]> {
    return this.page.evaluate(
      (name) =>
        window.backend.calls.filter((c) => c.name === name).map((c) => c.args),
      name,
    );
  }

  commands(): Promise<FakeCommand[]> {
    return this.page.evaluate(() => window.backend.commands);
  }

  get(
    key: 'config' | 'copied' | 'editorFiles' | 'unsavedChanges' | 'hasQuit',
  ): Promise<unknown> {
    return this.page.evaluate((key) => window.backend[key], key);
  }

  /** Sends an event as if it came from the menu bar or the window */
  emit(event: 'open-settings' | 'quit-requested'): Promise<void> {
    return this.page.evaluate((event) => window.backend.emit(event), event);
  }

  /** Saves a file as if the user did so in their own editor */
  saveInEditor(id: number, text: string): Promise<void> {
    return this.page.evaluate(
      ([id, text]) => {
        window.backend.editorFiles[id] = text;
      },
      [id, text] as const,
    );
  }
}

export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await use(new App(page));
    expect(errors, 'The app should not have any uncaught errors').toEqual([]);
  },
});
