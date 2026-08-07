import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { createMatrixRain } from './matrix.js';

export function main() {
  const container = document.getElementById('terminal');
  if (!container) return;

  const matrix = createMatrixRain();

  const term = new Terminal({
    theme: { foreground: '#00ff00', cursor: '#00ff00' }
  });

  const fit = new FitAddon();
  term.open(container);
  term.loadAddon(fit);
  // initial fit
  try { fit.fit(); } catch (e) { /* ignore */ }

  // Simple prompt and input handling (keeps existing behavior)
  let pastCommands = [];
  let currentCommand = '';
  // Cursor position within currentCommand (0 = before first char,
  // currentCommand.length = after last char). Tracked so ArrowLeft/ArrowRight
  // and mid-line insert/delete behave like a real shell.
  let cursorPos = 0;
  let commandIndex = 0;
  const user = 'guest';
  const domain = 'srivastava.pw';
  const pwd = '~';

  term.writeln("    __        __   _                            _ ");
  term.writeln("    \\ \\      \/ \/__| | ___ ___  _ __ ___   ___  | |");
  term.writeln("     \\ \\ \/\\ \/ \/ _ \\ |\/ __\/ _ \\| '\_ ` _ \\ \/ _ \\ | |");
  term.writeln("      \\ V  V \/  __\/ | (_| (_) | | | | | |  __\/ |_");
  term.writeln("       \\_/\\_/ \\___|_|\\___\\___\/|_| |_| |_|\\___| (_)");
  term.writeln('       ');
  term.writeln("    You have reached to Saket Srivastava's personal website!");
  term.writeln('       ');
  term.writeln("    Type `help' to see list of supported commands.");
  term.writeln('');

  function prompt() {
    const p = user + '@' + domain + ':' + pwd;
    term.write(p + '$ ');
  }

  function setCommand(command) {
      // Erase the currently rendered command from the screen by walking
      // back to the start, then rewrite with the new content.
      while (cursorPos > 0) { term.write('\b'); cursorPos--; }
      for(i=0;i<currentCommand.length;i++) {
        term.write(' ');
      }
      term.write('\b'.repeat(currentCommand.length));
      currentCommand = command;
      cursorPos = currentCommand.length;
      term.write(currentCommand);
  }

  // Submit the current line (Enter). Shared by desktop onKey and mobile
  // onData paths so behavior stays identical across input methods.
  async function submitLine() {
    // Make sure the visual cursor is at end-of-line before emitting newline.
    while (cursorPos < currentCommand.length) { term.write('\x1b[C'); cursorPos++; }
    term.writeln('');
    if (currentCommand.length > 0) {
      inputEnabled = false;
      commandIndex = pastCommands.length;
      pastCommands.push(currentCommand);
      commandIndex++;
      try {
        await executeCommand(currentCommand);
      } catch (err) {
        console.error(err);
      }
      currentCommand = '';
      cursorPos = 0;
      inputEnabled = true;
    }
    prompt();
  }

  // Ctrl+C interrupt (shell-style). Drops whatever is on the current line,
  // moves to a fresh line, prints "^C", stops the matrix rain if it happens
  // to be running, then emits a new prompt. The discarded input is NOT added
  // to history (matching bash/zsh). Shared by the onKey and onData paths.
  async function interruptLine() {
    // Walk the visible cursor to end-of-line, then blank the whole input
    // region with spaces and return the cursor to the start, so the ^C lands
    // on a clean line instead of overprinting half-typed text.
    while (cursorPos < currentCommand.length) { term.write('\x1b[C'); cursorPos++; }
    term.write('\b'.repeat(cursorPos));
    term.write(' '.repeat(currentCommand.length));
    term.write('\b'.repeat(currentCommand.length));
    term.writeln('^C');
    currentCommand = '';
    cursorPos = 0;
    if (matrix.isActive()) matrix.stop();
    prompt();
  }

  prompt();

  let inputEnabled = true;
  let suppressOnData = false;

  // Suppress the next onData tick. xterm fires BOTH onKey and onData for
  // control keys (Backspace, arrows) on desktop; if we handle the key in
  // onKey we must drop the duplicate, escaped data that follows on onData,
  // otherwise the tail of an escape sequence (e.g. "[A") is written to the
  // screen as printable text.
  function suppressNextOnData() {
    suppressOnData = true;
    setTimeout(() => { suppressOnData = false; }, 0);
  }

  // Redraw the portion of currentCommand from cursorPos to the end, then
  // move the visible cursor back to cursorPos. Call after mutating the
  // command string (insert/delete) so the screen reflects the new tail.
  function redrawTail() {
    const tail = currentCommand.slice(cursorPos);
    term.write(tail);
    // Move the visible cursor back to cursorPos (it advanced past the tail).
    if (tail.length > 0) term.write('\x1b[D'.repeat(tail.length));
  }

  // Delete the character immediately before the cursor (real-shell style),
  // shifting the remaining characters left by one. Works whether the cursor
  // is at the end of the line or mid-line. The classic "\b \b" sequence only
  // deletes the last char on the line and corrupts mid-line editing, so we
  // redraw the tail explicitly.
  function backspaceAtCursor() {
    if (cursorPos <= 0) return;
    term.write('\x1b[D');          // move left one column
    currentCommand = currentCommand.slice(0, cursorPos - 1) + currentCommand.slice(cursorPos);
    cursorPos--;
    // Redraw the (now shorter) tail and erase the stale char at end-of-line.
    const tail = currentCommand.slice(cursorPos);
    term.write(tail + ' ');        // trailing space clears the leftover char
    // Move the visible cursor back to cursorPos (we wrote tail.length + ' ').
    term.write('\x1b[D'.repeat(tail.length + 1));
  }

  // onKey handles only the control keys that onData does not reliably carry
  // (ArrowUp, ArrowDown, ArrowLeft, ArrowRight) plus Backspace. Printable
  // characters and Enter are handled by onData below, which is the
  // cross-platform event that fires on both desktop keyboards and mobile
  // soft keyboards. Handling printables here too would double-enter every
  // keystroke on desktop (onKey + onData).
  term.onKey((e) => {
    const ev = e.domEvent;

    if (!inputEnabled) return;

    if (ev.key === 'Backspace') {
      // Delete the character before the cursor; never eat the prompt.
      ev.preventDefault();
      backspaceAtCursor();
      suppressNextOnData();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      if (cursorPos > 0) {
        term.write('\x1b[D');
        cursorPos--;
      }
      suppressNextOnData();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      if (cursorPos < currentCommand.length) {
        term.write('\x1b[C');
        cursorPos++;
      }
      suppressNextOnData();
    } else if (ev.key === 'Home' || (ev.ctrlKey && ev.key === 'a')) {
      ev.preventDefault();
      while (cursorPos > 0) { term.write('\x1b[D'); cursorPos--; }
      suppressNextOnData();
    } else if (ev.key === 'End' || (ev.ctrlKey && ev.key === 'e')) {
      ev.preventDefault();
      while (cursorPos < currentCommand.length) { term.write('\x1b[C'); cursorPos++; }
      suppressNextOnData();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (commandIndex > 0) {
        setCommand(pastCommands[--commandIndex] || '');
      }
      suppressNextOnData();
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (commandIndex + 1 <= pastCommands.length) {
        setCommand(pastCommands[++commandIndex] || '');
      }
      suppressNextOnData();
    } else if (ev.ctrlKey && (ev.key === 'c' || ev.key === 'C')) {
      // Ctrl+C: shell-style interrupt. If there's a text selection, let the
      // browser/xterm do native copy instead (so users can grab output). When
      // nothing is selected, interrupt the line, print ^C, stop any matrix
      // rain, and drop to a fresh prompt. Not recorded in history (like bash).
      if (!term.hasSelection()) {
        ev.preventDefault();
        interruptLine();
        suppressNextOnData();
      }
    }
  });

  // onData is the cross-platform input event. It fires on both desktop
  // (physical keyboard) and mobile (soft keyboard / IME), so all printable
  // characters and Enter are handled here. This is the only path on mobile,
  // since onKey does not fire for soft-keyboard input.
  term.onData((data) => {
    if (!inputEnabled) return;
    if (suppressOnData) return;
    // Drop escape sequences outright (arrow keys, function keys, etc. emit
    // CSI/SS3 sequences like "\x1b[A"). These are control data, not command
    // text, and are already handled via onKey above on devices that emit
    // key events. Anything beginning with ESC must never be written as a
    // printable.
    if (data.charCodeAt(0) === 0x1b) return;
    // Ctrl+C arrives as 0x03 on platforms that route it through onData
    // (mobile soft keyboards / IMEs that don't fire onKey). Match the
    // onKey behavior: clear the line, print ^C, stop matrix rain if on,
    // and drop to a fresh prompt. Fire-and-forget like submitLine().
    if (data.indexOf('\x03') !== -1) {
      interruptLine();
      return;
    }
    for (const ch of data) {
      if (ch === '\r') {
        // Fire-and-forget; submitLine is async and re-enables input.
        submitLine();
        return;
      }
      const code = ch.charCodeAt(0);
      // Backspace (\b 0x08) or DEL (0x7f) — handle both, since some
      // platforms/IMEs emit DEL for the Backspace key. Delete the char
      // before the cursor; never eat the prompt.
      if (code === 0x08 || code === 0x7f) {
        backspaceAtCursor();
        continue;
      }
      // Ignore other control characters; printable handling only.
      if (code < 0x20) continue;
      // Insert at cursor position and redraw the tail so the post-cursor
      // characters shift right visually.
      term.write(ch);
      currentCommand = currentCommand.slice(0, cursorPos) + ch + currentCommand.slice(cursorPos);
      cursorPos++;
      redrawTail();
    }
  });

  // Focus the terminal on touch/click so mobile browsers open the soft
  // keyboard. xterm positions its helper textarea off-screen, which most
  // mobile browsers refuse to focus; the style.css override keeps it
  // in-view so focus works.
  container.addEventListener('touchstart', () => {
    const ta = term.textarea;
    if (ta) { ta.focus({ preventScroll: true }); }
  }, { passive: true });
  container.addEventListener('click', () => {
    const ta = term.textarea;
    if (ta) { ta.focus({ preventScroll: true }); }
  });

  // Handle paste via DOM paste event to avoid duplicating input
  document.addEventListener('paste', (ev) => {
    const clip = ev.clipboardData || window.clipboardData;
    const text = clip && clip.getData ? clip.getData('text') : '';
    if (text) {
      term.write(text);
      currentCommand += text;
    }
  });

  // Re-fit on window resize to keep terminal sized correctly. Also react to
  // mobile browser viewport changes (address bar show/hide, orientation).
  window.addEventListener('resize', () => {
    try { fit.fit(); } catch (e) { }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      try { fit.fit(); } catch (e) { }
    });
  }

  async function executeCommand(command) {
    if (command === 'help') {
      term.writeln('clear                       Clear command line');
      term.writeln("cv                          Print Saket's CV in markdown format");
      term.writeln('cv download                 Download CV in PDF');
      term.writeln('history                     Print command history');
      term.writeln('whoami                      List current user');
      term.writeln('tmaj                        Print a joke (alias tellmeajoke)');
      term.writeln('matrix                      Toggle matrix rain');
      term.writeln('matrix stop                 Stop matrix rain or Ctrl + C');
    } else if (command === 'clear') {
      term.clear();
    } else if (command === 'whoami') {
      term.writeln(user);
    } else if (command === 'history') {
      for (let i = 0; i < pastCommands.length; i++) term.writeln(pastCommands[i]);
    } else if (command === 'cv') {
      try {
        const res = await fetch('cv.md');
        const txt = await res.text();
        txt.split('\n').forEach(l => term.writeln(l));
      } catch (e) {
        term.writeln('Unable to load cv');
      }
    } else if (command === 'cv download') {
      term.writeln('Downloading...');
      try {
        const r = await fetch('cv.pdf');
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Saket CV.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (e) {
        term.writeln('Download failed');
      }
    } else if (command === 'tellmeajoke' || command === 'tmaj') {
      try {
        const r = await fetch('https://v2.jokeapi.dev/joke/Programming?format=txt');
        const txt = await r.text();
        term.writeln('');
        term.writeln(txt);
        term.writeln('');
      } catch (e) {
        term.writeln('Could not fetch joke');
      }
    } else {
      term.writeln(command + ': command not found');
    }
  }

  // Add fullscreen toggle command
  async function toggleFullScreen() {
    try {
      if (!document.fullscreenElement) {
        await container.requestFullscreen();
        // wait a tick then fit
        setTimeout(() => { try { fit.fit(); } catch (e) {} }, 100);
      } else {
        await document.exitFullscreen();
        setTimeout(() => { try { fit.fit(); } catch (e) {} }, 100);
      }
    } catch (e) {
      // ignore fullscreen errors
    }
  }

  // expose fullscreen command handling inside executeCommand
  const origExecute = executeCommand;
  executeCommand = async function(command) {
    if (command === 'fullscreen' || command === 'toggle-fullscreen') {
      await toggleFullScreen();
    } else {
      await origExecute(command);
    }
  }

  // ---- Matrix commands -------------------------------------------------
  // The rain effect itself lives in ./matrix.js (createMatrixRain). Here we
  // only wire the `matrix` / `matrix stop` commands to that controller and
  // let everything else fall through to the existing command handlers.
  const preMatrixExecute = executeCommand;
  executeCommand = async function(command) {
    if (command === 'matrix') {
      // No-arg `matrix` toggles the effect on/off.
      if (matrix.isActive()) {
        matrix.stop();
      } else {
        matrix.start();
      }
    } else if (command === 'matrix stop') {
      matrix.stop();
      term.writeln('matrix: stopped');
    } else {
      await preMatrixExecute(command);
    }
  }
}

// Expose for IIFE bundle consumers
if (typeof window !== 'undefined') {
  window.TerminalBundle = window.TerminalBundle || {};
  window.TerminalBundle.main = main;
}
