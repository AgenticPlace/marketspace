# TTY: a real shell in the RAGEbar, from simple to mastery and beyond

The RAGEbar on agenticplace.pythai.net has a terminal: press **T**. On its own it runs the site's commands. With
**tty** it can also run your own shell, on your own computer, through a small helper you start yourself: `aptty.py`.

This guide is in three parts, each in three steps. **Simple** gets you from nothing to `ls`. **Mastery** explains every
guard and every key. **Beyond** is what comes next, and what each step would cost in safety. The references are at the
bottom.

Written 2026-12-18 for aptty 1.0.1 and the RAGEbar layer `ap-rage-plus.js` 1.1.1.

---

## Part 1. Simple

### 1.1 What a TTY is, and why the page cannot just have one

**Short answer.** A TTY is a terminal: a place where you type a line, a shell runs it, and its output comes back. A web
page cannot start a program on your computer, and it should not be able to. So the page talks to a small program that
*you* start, and only while you leave it running.

**How it works.** `aptty.py` opens your shell (bash, zsh or whatever `$SHELL` says) inside a *pseudo-terminal*, a
pty, the same thing a terminal window gives a shell. It listens on your own computer only, at
`ws://127.0.0.1:7681/tty`. The RAGEbar connects there, proves it is the tab you mean by giving a pairing word, and
then passes your lines to the shell and the shell's output back to you.

**Technical detail.** The name comes from the teletypewriter. Unix keeps the idea in the kernel: a pty is a pair of
devices, a *master* side held by the program that draws the terminal (here, aptty.py) and a *slave* side that the
shell sees as its terminal (`/dev/pts/N`). The kernel's line discipline in between does echo, line editing, and turns
Ctrl-C into the SIGINT signal. aptty.py is the master side; the browser is only its screen and keyboard.

### 1.2 Start it, pair, run a command

1. **Download** [`aptty.py`](https://agenticplace.pythai.net/marketspace/tty/aptty.py). Read it first: it is one
   file, standard-library Python, about 357 lines. Its SHA-256 is printed in [its README](https://agenticplace.pythai.net/marketspace/tty/README.md).
2. **Run it** in a terminal on your computer:

   ```sh
   python3 aptty.py
   ```

   It prints a pairing word, like `cedar-onyx-raven-42`. The word is new every time you start it.
3. **In the RAGEbar:** press **RAGE**, then **T**, type `tty` and press Enter. When the helper answers, the field asks
   for the word. Type it. A red banner appears: *TTY · this page can run commands on your computer as you@yourhost*.
4. **Type** `ls`, `pwd`, `git status`. Each line goes to your shell when you press Enter.

**If nothing answers**, the field says so and prints these steps. The helper must be running before you type `tty`.
The first time, your browser may ask to let the site reach apps on this device: allow it (see 2.3).

### 1.3 End it

Any of these ends the session:

- **⏻ end** in the red banner, or type `tty off`;
- `exit` in the shell (or Ctrl-D on an empty line);
- **Ctrl-C in the helper's own terminal**, which stops aptty.py altogether;
- 15 minutes without input (change it with `--idle`).

Closing the tab ends it too. The pairing word stays only in that tab (sessionStorage), so a new tab asks again, and a
new run of aptty.py has a new word anyway.

---

## Part 2. Mastery

### 2.1 The guards: what the page can and cannot do

**Short answer.** While a session is open, the page can do anything *you* can do in a shell. That is the point of it,
and it is why the helper has six guards, all on by default, and why it shows you every line the page sends.

**How it works.**

| Guard | What it stops |
|---|---|
| **Loopback only.** The socket is bound to `127.0.0.1`. | Other computers on your network, or the internet, reaching it. |
| **Host must be `127.0.0.1:<port>` or `localhost:<port>`.** | *DNS rebinding*: a hostile site that makes its own name resolve to 127.0.0.1. |
| **Origin must be exactly `https://agenticplace.pythai.net`** (or each `--origin` you give). | Every other web page you have open. Browsers set `Origin` themselves; a page cannot fake it. |
| **The pairing word**, new each run, printed only in your terminal. Five wrong words and the helper exits. | A page on the right origin that you did not mean to connect, such as an old tab. |
| **One connection at a time.** A second one is told *busy* (close code 4009). | Two tabs driving one shell. |
| **Idle close** after 15 minutes without input (4008). And **not as root** unless `--allow-root`. | A forgotten session; a page with root's powers. |

**What it does not stop.** Anything that runs *as the agenticplace.pythai.net origin* and knows the word: that is, the
site itself. If the site were changed by someone else while you had a session open, they could type into your shell.
That is why the session is short, the word is per run, the banner is red, and the helper's own terminal shows every
line: watch it.

**Technical detail.** The check order in `Helper.handshake()` is: peer address, `Host`, `Origin`, then the request
line and the `Upgrade` header. A refusal before the upgrade is a plain HTTP 403 or 400, which a browser reports to the
page only as a failed connection, so a hostile page learns nothing but "no". The word is compared with
`hmac.compare_digest`, in constant time, lower-cased (so it can be typed in any case). It is 3 words from a list of 26
and a two-digit number: about 26³ × 90 ≈ 1.6 million choices, and five guesses end the run, so guessing is not a way in.

### 2.2 Line mode, keys, and what is not supported yet

**Short answer.** The field is a *line* terminal: you type a whole line in the field, Enter sends it. Output keeps its
colours. Full-screen programs (`vim`, `top`, `less`, `htop`) are not supported yet, and the field says so when one
starts.

**Keys in a TTY session:**

| Key | Sends |
|---|---|
| Enter | the line, and a newline |
| Ctrl-C (nothing selected) | the line so far and `^C`: the shell's job is interrupted (SIGINT) |
| Ctrl-D | end of input: on an empty line the shell exits |
| ↑ / ↓ | walk the field's own history (not the shell's) |
| Ctrl-L | clears the field (not the shell) |
| Tab | nothing yet: completion needs raw mode (see 3.1) |

`tty status`, `tty off` and `tty end` are caught by the field even while the shell has your typing. Everything else
goes to the shell, `tty` alone included (it prints your pty, `/dev/pts/N`).

**Technical detail.** The helper sets `TERM=dumb` (change with `--term`), so programs that look at `TERM` keep to plain
lines: `ls` and `git` drop their cursor tricks, and readline does not redraw. It sets `PAGER=cat` and `GIT_PAGER=cat` so
`git log` and `man` print instead of opening a pager, and `APTTY=1` so your shell profile can tell. The field draws the
output by a small parser: SGR colour codes (`ESC [ … m`, the 8 colours, bright, bold) become coloured spans; other
`ESC [` sequences, OSC titles (`ESC ] … BEL`) and charset switches are dropped; `\r` clears the line; backspace removes a
character. The start of an alternate screen (`ESC [ ? 1049 h`) is how a full-screen program announces itself, and that
is what triggers the "not supported yet" line.

### 2.3 Running it well: local tests, a user service, reading its log

**A local copy of the site.** The helper serves one origin. To use it with a copy of the site on your own machine:

```sh
python3 aptty.py --origin http://127.0.0.1:8803 --port 7698
```

and in the field type `tty 7698` (the port is kept for that tab). The site's own test does exactly this
(`deploy/test-rage-plus.mjs`), and `tools/tty_test.py` checks every guard against a running helper.

**As a user service** (Linux, systemd), so it starts when you log in. Only do this if you want the door open whenever
you are logged in; the word is then in the service's log:

```ini
# ~/.config/systemd/user/aptty.service
[Unit]
Description=aptty: a shell for the agenticplace RAGEbar (loopback only)

[Service]
ExecStart=/usr/bin/python3 %h/bin/aptty.py --idle 600
Restart=on-failure

[Install]
WantedBy=default.target
```

```sh
systemctl --user enable --now aptty
journalctl --user -u aptty -f        # the word, and every line the page sends
```

**Reading the log.** Every line is timed. `refused: Origin '…'` is another page trying; `WRONG pairing word` is a wrong
guess (the fifth stops the helper; a tab that closes before sending a word is `closed before pairing`, not a guess); `PAIRED with …` starts a session; `page → shell: …` is each line the page sent;
`ENDED: …` gives the reason and the bytes each way.

**Platforms.** Linux and macOS (Python 3.8 or newer). Windows has no pty in Python's standard library: run it inside
WSL. Browsers: Firefox, Chrome, Brave and Edge let an https page open `ws://127.0.0.1`, because the browser treats
127.0.0.1 as a secure context. **Chrome, Brave and Edge ask first:** since Chrome 142, a public site that wants to reach
your own computer needs your permission (Local Network Access), shown as a prompt to let the site reach apps and services
on this device. Allow it for agenticplace.pythai.net. If you blocked it, change it in the site settings (the icon left
of the address) and type `tty` again; until then the field reports that the helper did not answer, and the helper sees
nothing at all. **Safari** blocks it as mixed content, and the field says so.

---

## Part 3. Beyond

### 3.1 A full-screen terminal: raw mode and an emulator of our own

**What it is.** To run `vim` or `top`, the field would send every key as it is pressed (raw mode), and draw a screen:
a grid of cells with a cursor, scroll regions, an alternate screen, and the VT100/xterm control sequences that move
around it.

**How we would build it.** In-house, as the rest of the RAGEbar is: a VT parser (the state machine published by Paul
Flo Williams for DEC terminals is the standard description), a cell grid drawn to a canvas, and `TERM=xterm-256color`
in place of `dumb`. The helper needs no change: its wire is already bytes both ways and a size message.

**What it costs.** Nothing in safety: the page could already send any bytes. In work: the parser and the grid are the
largest part of any terminal; Tab completion, arrow-key history in the shell, and colour in `ls` all come with it.

### 3.2 The pty follows the field; several sessions as windows

**Size.** The helper already applies a size (`TIOCSWINSZ` on the pty, which sends the shell SIGWINCH). Today the field
estimates columns from its width when it pairs and on window resizes. With the emulator it would measure the grid
exactly and send the size whenever the panel is resized or docked.

**Several sessions.** The RAGEbar's response windows (`ragewindows.js`) can already be spawned, docked and moved. A
TTY window per session would need the helper to allow more than one connection, each with its own pty, and each still
paired. That widens the door: more than one page-driven shell at a time. The guard would be a hard limit (say three)
and one banner per window.

### 3.3 The agent proposes, you approve; the same helper for bankML and parsec-wallet

**Commands the agent proposes.** RAGE could suggest a command ("this is how to check that contract's owner: `cast
call …`"). The safe shape is: the suggestion appears as a line **you** press Enter on, never one sent for you; the
helper's log marks it as proposed; and nothing the agent writes reaches the shell without your key press. A mode
where the agent types by itself is a different product, and would need its own guards: an allow-list of commands, a
dry run, and a stop button that kills the process group.

**Other consoles.** The wire is small and general: a WebSocket on loopback, an origin, a word, bytes both ways. bankML's
console (its Savante UI already runs on 127.0.0.1) and parsec-wallet (whose Parsec Connect already listens on
`ws://127.0.0.1:9876`) could offer the same door for their own pages, each with its own origin and its own word.
They must not share one helper: one origin per helper is what keeps the guard simple.

**The risks as each step widens.**

| Step | New risk | The guard to keep |
|---|---|---|
| Line mode (today) | the site can type into your shell while paired | per-run word, short idle, red banner, log of every line |
| Raw mode | none new; programs like `vim` can be driven | the same |
| Several sessions | more than one shell open to the page | a hard limit, a banner per window |
| Agent proposes | a command you did not write | it waits for your Enter; logged as proposed |
| Agent runs | a command you did not see | allow-list, dry run, a kill switch; off by default |

---

## References

**The files** (the site's files are published on the site; the tests are in this repository)

- [`tty/aptty.py`](https://agenticplace.pythai.net/marketspace/tty/aptty.py): the helper; its docstring is the wire format.
- [`tty/README.md`](https://agenticplace.pythai.net/marketspace/tty/README.md): the download, its SHA-256, the short version.
- [`ap-rage-plus.js`](https://agenticplace.pythai.net/marketspace/ap-rage-plus.js): the RAGEbar's terminal and its TTY client.
- [`tools/tty_test.py`](../../tools/tty_test.py): the helper's guards, checked against a running copy.
- [`deploy/test-rage-plus.mjs`](../../deploy/test-rage-plus.mjs): the terminal and TTY in a real browser.

**Standards and manuals**

- [RFC 6455, The WebSocket Protocol](https://www.rfc-editor.org/rfc/rfc6455): the handshake, framing and close codes.
- [RFC 6454, The Web Origin Concept](https://www.rfc-editor.org/rfc/rfc6454): what `Origin` is and why a page cannot set it.
- [`pty(7)`](https://man7.org/linux/man-pages/man7/pty.7.html), [`termios(3)`](https://man7.org/linux/man-pages/man3/termios.3.html) and [`ioctl_tty(2)`](https://man7.org/linux/man-pages/man2/ioctl_tty.2.html) (`TIOCSWINSZ`): pseudo-terminals and their settings.
- [Python `pty`](https://docs.python.org/3/library/pty.html), [`select`](https://docs.python.org/3/library/select.html) and [`hmac.compare_digest`](https://docs.python.org/3/library/hmac.html#hmac.compare_digest).
- [ECMA-48, Control Functions for Coded Character Sets](https://ecma-international.org/publications-and-standards/standards/ecma-48/): the escape sequences, SGR colours included.
- [XTerm Control Sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html): the alternate screen and everything a full-screen emulator must draw.
- [A parser for DEC's ANSI-compatible video terminals](https://vt100.net/emu/dec_ansi_parser): the state machine for 3.1.
- [Mixed content (W3C)](https://www.w3.org/TR/mixed-content/) and [Secure contexts](https://www.w3.org/TR/secure-contexts/): why `ws://127.0.0.1` is allowed from an https page.
- [Local Network Access](https://wicg.github.io/local-network-access/): Chrome's permission prompt for pages reaching local devices.
- [DNS rebinding (OWASP)](https://owasp.org/www-community/attacks/DNS_Rebinding): why the helper checks `Host`.

**Bottomless.** For anything this guide does not answer, ask RAGE: press **RAGE** on any page of the site and type the
question; `:corpus self` searches RAGE's own documents.
