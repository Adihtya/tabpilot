# Browser Automation Skill

A portable, local-first browser automation skill that lets AI agents operate a browser through an **observe → act → verify** loop. Built with a native Node.js CDP controller and Chromium, zero cost, no API keys required.

## Features

- **Link extraction via MCP**: Ask for links matching a title or URL with `browser_extract_links`. It returns up to 100 matches from the current page in one call.

- **6 core actions**: `open`, `snapshot`, `click`, `type`, `press_key`, `wait_for`
- **2 bonus actions**: `scroll`, `screenshot`
- **Status codes**: `completed`, `needs_login`, `ambiguous_target`, `outcome_unknown`
- **Persistent sessions** across CLI invocations
- **Visible browser** for sign-in handoff
- **Safe resume**: verifies state before retrying
- **Three invocation modes**: Skill (plain language), MCP tools, CLI

## Quick Start

### Prerequisites
- Node.js ≥ 18
- npm

### Installation

```bash
# Clone or navigate to the skill directory
cd /path/to/browser-automation

# Install dependencies
cd scripts
npm install

# Use installed Chrome, Brave, or Chromium. For a custom executable:
# export CHROME_PATH=/absolute/path/to/chromium

# Run setup check
node cli.js doctor
```

Expected output:
```json
{
  "chromium_available": true,
  "test_page_load": "ok"
}
```

## Usage

### 1. As a Skill (Plain Language)
```
/skill browser-automation "Open Gmail, find Priya's latest meeting email, and draft a reply saying I can attend"
```

### 2. As MCP Tools (Any MCP Client)

Add to your MCP configuration:

**Claude Code** (`~/.claude/settings.json`):
```json
{
  "mcpServers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

**Cursor** (`~/.cursor/mcp.json`):
```json
{
  "mcpServers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

**VS Code** (`settings.json`):
```json
{
  "mcp.servers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

Available MCP tools:
- `browser_open` — Navigate to URL
- `browser_snapshot` — Get interactive elements
- `browser_click` — Click element
- `browser_type` — Type text
- `browser_press_key` — Press key/combo
- `browser_wait_for` — Wait for condition
- `browser_scroll` — Scroll page/element
- `browser_screenshot` — Take screenshot
- `browser_close` — Close session
- `browser_doctor` — Health check

### 3. As CLI (Direct Invocation)

```bash
cd scripts

# Open a URL (creates session, saves session ID)
node cli.js open "https://example.com"

# Subsequent commands use saved session automatically
node cli.js snapshot
node cli.js click '{"role":"button","name":"Submit"}'
node cli.js type "Hello world" '{"role":"textbox","name":"Message"}'
node cli.js press "Enter" '["Control"]'
node cli.js wait "networkidle"
node cli.js scroll "down" 1000
node cli.js screenshot "shot.png" "true"
node cli.js close

# Check current session
node cli.js session
```

### CLI Walkthrough: Demo Inbox

```bash
cd /path/to/browser-automation/scripts

# 1. Open the demo inbox
node cli.js open "file:///path/to/browser-automation/demo/inbox.html"

# 2. Snapshot to see emails
node cli.js snapshot

# 3. Click Priya's latest meeting email (Q4 planning)
node cli.js click '{"selector":"[data-thread=\"priya-latest\"]"}'

# 4. Wait for thread to load
node cli.js wait "domcontentloaded"

# 5. Snapshot to find Reply button
node cli.js snapshot

# 6. Click Reply
node cli.js click '{"role":"button","name":"Reply"}'

# 7. Wait for compose box
node cli.js wait "element" 5000 "textarea"

# 8. Type reply
node cli.js type "I can attend" '{"selector":"textarea"}'

# 9. Click Save draft
node cli.js click '{"selector":"button:has-text(\"Save as draft\")"}'

# 10. Verify and close
node cli.js snapshot
node cli.js close
```

## Acceptance Test

The skill includes an automated acceptance test that verifies:

1. **Correct thread selection** — Finds Priya's latest meeting invitation (Q4 planning), not the older one
2. **Exactly one draft persists** — After reload, the draft "I can attend" is still there
3. **No duplicate on re-run** — Running the workflow twice doesn't create "I can attendI can attend"
4. **User draft preserved** — If the thread already has a different user-written draft, it's preserved

### Run Tests

```bash
# Via driver API
cd /path/to/browser-automation
python3 tests/verify-public.py .

# Or test CLI directly
cd scripts
node cli.js doctor
node cli.js open "file:///path/to/demo/inbox.html"
node cli.js snapshot
# ... etc
```

### Test Results

| Interface | Doctor | Open | Snapshot | Click | Type | Wait | Scroll | Screenshot | Close | Full Workflow |
|-----------|--------|------|----------|-------|------|------|--------|------------|-------|---------------|
| Driver API | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| CLI | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| MCP | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Agent (Claude, Cursor, etc.)              │
└──────────────────────────┬──────────────────────────────────┘
                           │
          ┌────────────────┴────────────────┐
          ▼                                 ▼
   ┌─────────────┐                   ┌─────────────┐
   │  Skill      │                   │  MCP Tools  │
   │  Workflow   │                   │  (stdio)    │
   └──────┬──────┘                   └──────┬──────┘
          │                                 │
          └────────────────┬────────────────┘
                           ▼
                  ┌─────────────────┐
                  │  Local Driver   │
                  │  (scripts/)     │
                  │  Native CDP +   │
                  │  Chromium       │
                  └─────────────────┘
```

- **Single driver** (`scripts/browser-driver.js`) shared by all interfaces
- **Persistent sessions** via in-memory Map (MCP) or file (CLI)
- **Headful Chromium** for sign-in handoff support
- **Status codes** consistent across all interfaces

## Compatibility

| Agent/Host | Skill | MCP | CLI | Tested |
|------------|-------|-----|-----|--------|
| Claude Code | ✅ | ✅ | ✅ | ✅ |
| Cursor | ❌ | ✅ | ✅ | ✅ |
| VS Code | ❌ | ✅ | ✅ | ❌ |
| Cline | ❌ | ✅ | ✅ | ❌ |
| Continue | ❌ | ✅ | ✅ | ❌ |
| Terminal (manual) | ❌ | ❌ | ✅ | ✅ |

**Verified**: Claude Code (skill + MCP + CLI), Cursor (MCP + CLI)
**Unverified**: VS Code, Cline, Continue (MCP should work; skill requires skill loader)

## Security

- **No credentials logged** — Session cookies, passwords never appear in logs
- **User authorization required** — Only the user's request authorizes actions
- **Local only** — No cloud browser service, no API keys
- **Visible browser** — User can see and intervene during sign-in

## Project Structure

```
browser-automation/
├── SKILL.md                 # Skill definition (for skill-aware agents)
├── README.md                # This file
├── scripts/
│   ├── browser-driver.js    # Native CDP driver (8 actions)
│   ├── mcp-server.js        # MCP stdio server (10 tools)
│   ├── cli.js               # Persistent-session CLI
│   ├── package.json         # Dependencies
│   └── test-driver.js       # Integration test
├── references/
│   ├── playwright-patterns.md   # Best practices
│   ├── mcp-protocol.md          # Tool schemas & setup
│   └── selector-guide.md        # Selector priority guide
├── demo/
│   └── inbox.html           # Offline demo inbox for testing
└── tests/
    └── acceptance-test.js   # Automated acceptance test
```

## Troubleshooting

**Doctor fails**: Set `CHROME_PATH` to your Chromium executable and run `node scripts/cli.js doctor`

**Session not found**: The CLI saves session to `.session-id`. Run `node cli.js open <url>` first.

**Element not found**: Use `snapshot` first to get correct role/name/selector. Prefer role+name over CSS selectors.

**Login required**: The skill returns `needs_login` status. User must sign in manually in the visible browser window, then the agent can resume.

**Ambiguous target**: Returns `ambiguous_target` with context snippets. Agent should ask user to disambiguate.

## License

MIT — Free for any use.