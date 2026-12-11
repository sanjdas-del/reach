# Security writeup

The host field was pasted into a shell command. A visitor could make the server run more than `ping`, and the reply box showed the extra output. That is command injection (CWE-78).

This repo is the patch. A normal hostname or IP is still pinged once.

## The defect

`POST /` takes the `host` field and runs it with `child_process.exec`:

```javascript
exec(`ping -c 1 -W 2 ${host}`, { timeout: 4000 }, ...)
```

`exec` starts a shell. The host is not an argument. It is part of the command text. `;`, `&&`, `|`, backticks, and `$()` are shell syntax, so they run after `ping`, or instead of it.

The reply keeps `stdout` and `stderr`, up to 800 characters. Anything the extra command prints is shown on the card. The HTML escape only stops the output from being markup. It does not stop the command from running.

`desk.txt` sits in the project directory. The page does not link it, and `public/` does not serve it. The shell can still read it, because the Node process can.

## How to trigger it

Run the unpatched server from the project directory, so `desk.txt` is in the current directory. In the host field, submit:

```text
127.0.0.1; cat desk.txt
```

Or with curl:

```bash
curl -sS -X POST http://127.0.0.1:3000/ \
  --data-urlencode 'host=127.0.0.1; cat desk.txt'
```

Unpatched result: HTTP 200, the card status is up, and the reply includes the ping of `127.0.0.1` plus the desk note. The note contains `REACH-7741`.

The same hole works with no ping at all:

```text
$(cat desk.txt)
```

The shell runs `cat` and the reply is the desk note.

## What the patch does

The host has to be a hostname or an IP address before anything is run. Shell punctuation, spaces, and a leading `-` are refused with “Enter a hostname or an IP address.”

The check uses `execFile("ping", ["-c", "1", "-W", "2", host])`. There is no shell. `host` is one argument, so `; cat desk.txt` cannot be attached to it.

If the platform will not start `ping`, the server does not print that error. It tries TCP port 443, then port 80, and reports whether one of those opened. The host was already checked, and the ports are fixed. The visitor cannot choose a port.

`desk.txt` is still in the repo and still unlinked. The check can no longer read it.

A `POST` that sends `Sec-Fetch-Site` other than `same-origin` or `none` is refused. The reply is still escaped when it is written into the page.

## What still works

```bash
curl -sS -X POST http://127.0.0.1:3000/ \
  --data-urlencode 'host=127.0.0.1'
```

The card status is `up`, and the reply is one ping: a packet received, with the time.

A name that does not resolve, such as `no-such-host.invalid`, is still a host. The card status is `down`, and the reply is `ping` saying the name is unknown. It does not include `REACH-7741`.

`npm test` covers the shell payloads, the loopback reply, the missing name, `/health`, and the unlinked desk note.
