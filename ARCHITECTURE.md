# Architecture

Reach checks one club host. One Node process serves the page and runs `ping`. Nothing is written to a database.

```mermaid
sequenceDiagram
  participant Browser
  participant Node as Node (server.js)
  participant Ping as ping

  Note over Node: Two example rows are fixed in the process
  Browser->>Node: GET /
  Node-->>Browser: Form and the example table
  Browser->>Node: POST / host
  Note over Node: Hostname or IP only
  Node->>Ping: ping -c 1 -W 2 host
  Ping-->>Node: Reply text, or an error
  Node-->>Browser: Card with up or down, plus the reply
```

## What process sends the check

The browser does not ping anyone. It posts the form to this server.

The Node process then starts the `ping` program once: one packet, two-second wait. `ping` sends the ICMP check and prints the reply. Node puts that text on the card.

Some hosts, including Render, refuse to start `ping`. The same request then tries a TCP connection to port 443, and port 80 if 443 is closed. The card still says `up` or `down`. An open port looks like `tcp 443 open, 40 ms`. A name that does not resolve still says `Name or service not known`.

The recent rows for `shop-printer.club` and `booth-cam.club` are not checks. They are two objects in `server.js`, drawn on every page.

## What the form accepts

One field, `host`. A hostname such as `shop-printer.club`, or an IP such as `127.0.0.1`.

Unpatched, that string was concatenated into a shell command, so the field also accepted shell syntax. Patched, anything that is not a hostname or an IP is refused before `ping` starts.

## What a reply looks like

When the host answers, the card status is `up`. The reply is the `ping` text: one packet sent, one received, and the time. For this machine, `127.0.0.1` looks like that.

When the host does not answer, the card status is `down`. The reply is the `ping` error. A missing name such as `no-such-host.invalid` says the name is unknown. A host that is silent until the wait expires says the packet was lost. The card still appears. The status is the difference.

## What else is in the repo that the page does not link

`desk.txt`. It is a desk note, and it contains `REACH-7741`. It is not in `public/`, and no route sends it. The home page, the stylesheet, and `/health` never mention it.

`SECURITY.md` and `ARCHITECTURE.md` are the writeup and this sketch. They are not linked from the check page either.

## Routes in `server.js`

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/` | The form and the two example checks |
| POST | `/` | Pings one host and shows the card |
| GET | `/health` | `{ "ok": true }` |
| GET | `/styles.css` | The stylesheet |

`GET /desk.txt` is not a route. It does not return the note.

## Where the patch sits

Unpatched, `POST /` built the string `` ping -c 1 -W 2 ${host} `` and gave it to a shell. The patch checks the host, then starts `ping` with that host as one argument. A public name and a loopback address both still get one ping.

## Hosting

One web process. `PORT` selects the port and the process listens on `0.0.0.0`. The health check is `/health`.

The check needs the `ping` program. The Dockerfile installs it. On Render, use the Docker runtime so that program is in the image. `docker compose up --build` publishes port 3000.
