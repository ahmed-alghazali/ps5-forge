# ps5-forge

<div align="center">

![ps5-forge banner](https://img.shields.io/badge/ps5--forge-v1.0.0-00d4aa?style=for-the-badge&logo=playstation&logoColor=white&labelColor=0a0a0f&color=00d4aa)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-4.28-000000?style=for-the-badge&logo=fastify&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-ffaa00?style=for-the-badge)

**A local-only, zero-telemetry PS5 Homebrew, Dump & Payload Workstation**

[Features](#-features) • [Quick Start](#-quick-start) • [Architecture](#-architecture) • [Screenshots](#-screenshots) • [API](#-api-reference) • [CLI](#-cli-reference) • [Development](#-development)

</div>

---

## ✨ Features

### 🎮 **Payload Deck**
- **Console Profiles** — Save multiple PS5 configurations (IP, ports, payload directories)
- **Payload Chains** — Ordered sequences with configurable delays (e.g., `kstuff` → 2500ms → `ShadowMount+` → 1000ms → `Kraken Mount`)
- **Live Execution Log** — Real-time status with byte counts, durations, and error details
- **Quick Send** — One-click payload delivery with dry-run/mock mode
- **Dry-Run Testing** — Built-in mock PS5 listener for safe development

### 📁 **Dump & Container Inspector**
- **Directory Scanner** — Analyzes PS5 game dump folders and container files (`.ffpfsc`, PKG, unpacked)
- **Health Badges** — 🟢 Healthy / 🟡 Warning / 🔴 Critical with detailed diagnostics
- **File Verification** — Checks for `sce_sys/param.sfo`, `eboot.bin`, `icon0.png`, `pic0/1.png`, `snd0.at9`, `changeinfo.xml`, `playgo-chunk`, `license.dat`
- **Size Calculation** — Total footprint and file count per title
- **Batch Scanning** — Scan entire root directories for multiple dumps

### 🔧 **SFO / Hex Editor**
- **Binary Parser** — Full `param.sfo` spec support (UTF-8 strings, int32, key/data table alignment)
- **JSON Support** — Seamless `param.json` editing
- **Interactive Key-Value Editor** — Edit `TITLE`, `TITLE_ID`, `APP_VER`, `SYSTEM_VER`, `CATEGORY`, `PARENTAL_LEVEL` with validation
- **Live Hex Diff** — Byte-level before/after preview before saving
- **Automatic Backups** — `.bak` files with timestamp, one-click restore
- **Known Keys Validation** — Prevents invalid entries with format checking

### 📡 **FTP Explorer**
- **Dual-Pane Interface** — Local ↔ PS5 file transfer with drag-and-drop feel
- **SHA-256 Verification** — Automatic hash comparison on upload/download
- **Mock FTP Server** — Embedded test server for CI/CD and offline development
- **Directory Navigation** — Browse, create, delete, and verify files
- **Transfer Progress** — Real-time progress bars with verification status

### 🎮 **Simulator / Demo Mode**
- **Zero-Config Testing** — All features work without a live PS5
- **Realistic Fixtures** — `kstuff`, `ShadowMount+`, `Kraken Mount`, `Frame Gen`, `Fan Control` payloads
- **Sample Dumps** — Healthy (God of War Ragnarök), Warning (Spider-Man 2), Critical (Corrupted) game dumps
- **Sample param.sfo** — Multiple templates for editing practice
- **Execution Logs** — Pre-generated chain execution scenarios

---

## 🚀 Quick Start

### Prerequisites
- **Node.js 20+**
- **npm 10+**

### Installation

```bash
# Clone and enter directory
git clone https://github.com/yourusername/ps5-forge.git
cd ps5-forge

# Install dependencies
npm install

# Initialize simulator fixtures
npm run fixtures

# Build TypeScript
npm run build

# Start server
npm start
```

### Development Mode

```bash
# Hot-reload development server
npm run dev

# Run tests
npm test

# Run E2E UI tests (requires server running)
npm run test:ui

# Type checking
npm run typecheck
```

### Access the Web UI

Open **http://localhost:3000** in your browser.

The **Simulator Mode** is enabled by default (🟡 indicator in header). All features work immediately with built-in demo data.

---

## 🏗 Architecture

```
ps5-forge/
├── bin/
│   └── ps5-forge.ts          # CLI entry point
├── public/
│   └── index.html            # Dark flight-deck SPA (single file)
├── server/
│   ├── index.ts              # Fastify server + static serving
│   ├── routes/
│   │   ├── param-sfo.ts      # SFO/JSON API endpoints
│   │   ├── dump-scanner.ts   # Dump scanning endpoints
│   │   ├── payload-sender.ts # Payload/chain endpoints
│   │   ├── ftp-client.ts     # FTP endpoints
│   │   └── config.ts         # Config/health endpoints
│   └── services/
│       ├── param-sfo.ts      # Binary SFO parser/serializer
│       ├── dump-scanner.ts   # Game dump analyzer
│       ├── payload-sender.ts # TCP injector + chain sequencer
│       ├── ftp-client.ts     # FTP client + mock server
│       ├── config-store.ts   # Local .ps5-forge.json persistence
│       └── simulator.ts      # Demo fixtures generator
├── shared/
│   └── types/index.ts        # TypeScript interfaces
├── tests/
│   ├── *.test.ts             # Unit/integration tests
│   └── ui.e2e.test.ts        # Playwright E2E tests
├── scripts/
│   ├── init-fixtures.ts      # Fixture initialization
│   └── capture-screenshots.ts # Playwright screenshot capture
├── fixtures/                 # Generated demo data (gitignored)
├── backups/                  # SFO backups (gitignored)
├── docs/                     # Screenshots for README
└── .ps5-forge.json          # Local config (gitignored)
```

### Tech Stack

| Layer | Technology |
|-------|------------|
| **Runtime** | Node.js 20+ (ESM) |
| **Language** | TypeScript 5.5 (strict mode) |
| **Backend** | Fastify 4 + WebSocket |
| **Frontend** | Vanilla ES Modules + CSS Custom Properties |
| **Testing** | Node.js `--test` + Playwright |
| **CLI** | Commander.js |
| **FTP** | `ftp` + custom mock server |
| **Crypto** | Node.js `crypto` (SHA-256) |

---

## 📸 Screenshots

<div align="center">

### Payload Deck
![Payload Deck](docs/screenshot-payloads.png)

### SFO / Hex Editor
![SFO Editor](docs/screenshot-sfo-editor.png)

### Dump Inspector
![Dump Inspector](docs/screenshot-dump-inspector.png)

### FTP Explorer
![FTP Explorer](docs/screenshot-ftp-explorer.png)

### Full Dashboard
![Dashboard](docs/screenshot-dashboard.png)

</div>

---

## 📚 API Reference

### Base URL
```
http://localhost:3001/api
```

### Param SFO
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/param-sfo/inspect` | Parse param.sfo or param.json |
| `POST` | `/param-sfo/edit` | Edit entries with backup |
| `POST` | `/param-sfo/hex-diff` | Preview byte-level changes |
| `POST` | `/param-sfo/restore-backup` | Restore from backup |
| `GET` | `/param-sfo/backups` | List available backups |
| `GET` | `/param-sfo/known-keys` | Get valid key list |

### Dump Scanner
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/dump-scanner/scan` | Scan single directory |
| `POST` | `/dump-scanner/scan-multiple` | Scan multiple directories |
| `POST` | `/dump-scanner/scan-root` | Scan root for game dumps |
| `GET` | `/dump-scanner/demo` | Get demo scan results |

### Payload & Chains
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/payload/profiles` | List console profiles |
| `POST` | `/payload/profiles` | Create profile |
| `DELETE` | `/payload/profiles/:id` | Delete profile |
| `GET` | `/payload/chains` | List payload chains |
| `POST` | `/payload/chains` | Create chain |
| `PUT` | `/payload/chains` | Update chain |
| `DELETE` | `/payload/chains/:id` | Delete chain |
| `POST` | `/payload/send` | Send single payload |
| `POST` | `/payload/execute-chain` | Execute chain |
| `GET` | `/payload/chains/:id/logs` | Get execution logs |
| `GET` | `/payload/demo` | Get demo chains/logs |

### FTP
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/ftp/connect` | Connect to FTP |
| `POST` | `/ftp/disconnect` | Disconnect |
| `POST` | `/ftp/list` | List directory |
| `POST` | `/ftp/upload` | Upload file |
| `POST` | `/ftp/download` | Download file |
| `POST` | `/ftp/verify` | Verify file hash |
| `POST` | `/ftp/mkdir` | Create directory |
| `POST` | `/ftp/delete` | Delete file |
| `GET` | `/ftp/status/:id` | Connection status |

### Config
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/config` | Get full config |
| `PUT` | `/config` | Update config |
| `GET` | `/config/simulator` | Simulator status |
| `POST` | `/config/simulator` | Toggle simulator |
| `GET` | `/health` | Health check |

---

## 💻 CLI Reference

```bash
# Start web server
ps5-forge server [--port 3000] [--host 0.0.0.0]

# Param SFO operations
ps5-forge sfo inspect <file> [--json]
ps5-forge sfo edit <file> --set KEY=VALUE [--set ...] [--backup]
ps5-forge sfo create-sample <output>

# Dump scanning
ps5-forge dump scan <path> [--json]
ps5-forge dump scan-root <path> [--json]

# Payload operations
ps5-forge payload send --ip <ip> --port <port> --file <path> [--dry-run]
ps5-forge payload create-samples <output-dir>

# Chain operations
ps5-forge chain list [--json]
ps5-forge chain execute <chain-id> [--dry-run]

# Profile management
ps5-forge profile create -n <name> -i <ip> -p <payloadPort> -f <ftpPort> -d <payloadDir> [-u <user>] [-w <pass>]
ps5-forge profile list [--json]
ps5-forge profile delete <id>

# FTP operations
ps5-forge ftp connect -i <ip> -p <port> [-u <user>] [-w <pass>] [--mock]
ps5-forge ftp upload -i <ip> -p <port> -l <local> -r <remote> [--mock]

# Simulator
ps5-forge simulator --init [--list-dumps]
```

---

## 🛠 Development

### Project Structure

```
src/
├── server/           # Backend (Fastify)
│   ├── routes/       # API endpoints
│   └── services/     # Business logic
├── shared/types/     # Shared TypeScript interfaces
├── bin/              # CLI entry point
├── public/           # Frontend (single HTML file)
├── tests/            # Test files
└── scripts/          # Build/dev scripts
```

### Running Tests

```bash
# Unit tests (Node.js native test runner)
npm test

# Watch mode
npm run test:watch

# E2E tests (requires server on :3001)
npm run test:ui

# Type checking
npm run typecheck
```

### Adding Features

1. **Backend**: Add service in `server/services/`, route in `server/routes/`
2. **Frontend**: Modify `public/index.html` (CSS/JS in `<style>`/`<script type="module">`)
3. **Types**: Update `shared/types/index.ts`
4. **Tests**: Add `tests/feature.test.ts`
5. **CLI**: Extend `bin/ps5-forge.ts`

### Code Style

- **TypeScript strict mode** — no `any`, explicit types
- **ES Modules** — `import`/`export` only
- **Functional core** — services are stateless, config via DI
- **Error handling** — `APIResponse` wrapper, no thrown errors in routes
- **Validation** — Zod-like manual validation in routes

---

## 🔒 Security & Privacy

- **Zero Telemetry** — No analytics, no network calls except to your PS5
- **Local Only** — All data stays on your machine (`.ps5-forge.json`, `backups/`, `fixtures/`)
- **No External Dependencies** — No CDN, no tracking, no auto-updates
- **Input Validation** — All API endpoints validate and sanitize
- **Mock Modes** — Test payloads/FTP without touching real hardware

---

## 📄 License

**MIT License** — Free for personal and commercial use.

```
Copyright (c) 2024 ps5-forge contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Commit Convention

```
type(scope): description

feat(payload): add new chain step type
fix(sfo): handle edge case in key table parsing
docs(readme): update API reference
test(dump): add critical dump scenario
refactor(ftp): simplify mock server
```

---

## 🙏 Acknowledgments

- **PS5 Homebrew Community** — For reverse engineering and documentation
- **Fastify Team** — For the excellent web framework
- **Playwright** — For reliable E2E testing
- **All Contributors** — Who make this project possible

---

<div align="center">

**Built with ❤️ for the PS5 homebrew community**

[Report Bug](https://github.com/ahmed-alghazali/ps5-forge/issues) • [Request Feature](https://github.com/ahmed-alghazali/ps5-forge/issues) • [Discussions](https://github.com/ahmed-alghazali/ps5-forge/discussions)

</div>