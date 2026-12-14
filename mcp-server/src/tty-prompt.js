import fs from 'node:fs';
import tty from 'node:tty';
import { StringDecoder } from 'node:string_decoder';

export async function promptHiddenPassphrase(prompt = 'Kevlify vault passphrase: ') {
  const device = process.platform === 'win32' ? 'CONIN$' : '/dev/tty';
  let fd;
  let input;
  try {
    fd = fs.openSync(device, 'r+');
    input = new tty.ReadStream(fd);
  } catch {
    throw new Error('An interactive local terminal is required to unlock the .authpro file. Do not put the passphrase in an MCP setting or .env file.');
  }

  const decoder = new StringDecoder('utf8');
  const originalRaw = input.isRaw ?? false;
  return new Promise((resolve, reject) => {
    let value = '';
    let finished = false;
    const output = (text) => {
      try { fs.writeSync(fd, text); } catch { /* terminal may have closed */ }
    };
    const finish = (error) => {
      if (finished) return;
      finished = true;
      try { input.setRawMode(originalRaw); } catch { /* best effort */ }
      input.pause();
      input.destroy();
      try { fs.closeSync(fd); } catch { /* already closed */ }
      output('\n');
      if (error) reject(error);
      else resolve(value);
    };

    try { input.setRawMode(true); } catch {
      finish(new Error('Could not enable hidden passphrase input on this terminal.'));
      return;
    }
    output(prompt);
    input.on('data', (chunk) => {
      for (const character of decoder.write(chunk)) {
        if (character === '\u0003') {
          finish(new Error('Passphrase entry cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish(null);
          return;
        }
        if (character === '\b' || character === '\u007f') {
          const chars = Array.from(value);
          if (chars.length) {
            chars.pop();
            value = chars.join('');
            output('\b \b');
          }
          continue;
        }
        if (character >= ' ' && Buffer.byteLength(value + character, 'utf8') <= 1024) {
          value += character;
          output('*');
        }
      }
    });
    input.on('end', () => finish(new Error('Terminal input closed before the passphrase was entered.')));
    input.on('error', finish);
    input.resume();
  });
}
