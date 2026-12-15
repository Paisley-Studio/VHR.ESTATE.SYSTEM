// Opens a bank statement, asking for its password when it is locked (banks often send PDF statements
// protected with the account holder's ID or account number). The password is used only in this
// browser to read the file: it is never sent to the server or stored.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from './ui.js';
import { openModal } from './modal.js';
import { readStatement } from '../admin/statement-reader.js';

/** Resolves the read statement ({ lines, kind, note, unlocked }), or null when the user cancels. */
export async function openStatement(file) {
  try { return await readStatement(file); } catch (e) { if (!e?.locked) throw e; }
  return new Promise((resolve, reject) => {
    let result = null;
    const m = openModal({
      title: 'Statement is locked', size: 'sm',
      body: html`<form data-unlock novalidate class="stack">
        <div class="unlock-head"><span class="unlock-ic">${icon('lock')}</span><div><b class="break">${file.name}</b><small class="muted">This statement is password-protected. Enter the password the bank gave you to open it.</small></div></div>
        <div data-err></div>
        <div class="field"><label for="stmt-pw">Statement password</label>
          <div class="pw-wrap"><input id="stmt-pw" class="input" type="password" name="pw" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="e.g. your ID or account number" required autofocus>
          <button type="button" class="icon-btn" data-show aria-label="Show password">${icon('eye')}</button></div>
          <small class="hint">Used only on this computer to read the file. It is not saved or sent anywhere.</small></div>
      </form>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-open>${icon('key-round')}Unlock & read</button>`,
    });
    const form = $('[data-unlock]', m.el); const input = $('#stmt-pw', m.el); const err = $('[data-err]', m.el); const go = $('[data-open]', m.el);
    const tryOpen = () => {
      const password = input.value;
      if (!password) { mount(err, alert('Enter the password.', 'warn', 'info')); input.focus(); return; }
      busy(go, async () => {
        try {
          const read = await readStatement(file, { password });
          result = { ...read, unlocked: true };
          m.close(result);
        } catch (e) {
          if (e?.locked) { mount(err, alert(e.message, 'bad', 'circle-x')); input.select(); return; }
          m.close(); reject(e);
        }
      }, 'Unlocking');
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); tryOpen(); });
    go.addEventListener('click', tryOpen);
    $('[data-show]', m.el).addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; input.focus(); });
    m.closed.then(() => resolve(result));
  });
}
