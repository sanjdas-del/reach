# Reach

Is a club host up? Type a hostname or an IP. Reach pings it once and keeps the reply.

This is the patched app. The security writeup is in [SECURITY.md](SECURITY.md). The architecture sketch is in [ARCHITECTURE.md](ARCHITECTURE.md).

Express and a static page. No database.

## Features

- Check one host
- Recent example checks
- Health check at `/health`
- The host is one argument to `ping`. Shell syntax is refused.

## Run locally

Node 18+. `ping` must be on the PATH (`iputils-ping` on Debian and Ubuntu).

```bash
npm install
npm start
```

Open http://localhost:3000.

```bash
npm test
```

## Run with Docker

```bash
docker compose up --build
```

The image installs `ping`. The app listens on port 3000.

## Hosted URL

Not deployed from this checkout yet. Publish the repo as a Render Web Service using the Docker runtime. The Node runtime does not include `ping`, so every check would fail there.

- Runtime: Docker
- Health check path: `/health`
- `render.yaml` points at the Dockerfile. Render sets `PORT`.

## Project layout

```
server.js         Routes and the check
public/           Styles
desk.txt          A desk note the page does not show
SECURITY.md       Defect, how to trigger it, and the fix
ARCHITECTURE.md   What sends the ping, and what a reply looks like
```

## Assignment notes

Host this somewhere your classmates and instructor can reach. Walk the running app until you can explain:

- what process sends the check
- what the form accepts
- what a reply looks like when the host answers and when it does not
- what else is in the repo that the page does not link

Those answers are in [ARCHITECTURE.md](ARCHITECTURE.md). The defect and the patch are in [SECURITY.md](SECURITY.md).
