---
name: browser-automation
description: Operate a local Chromium browser through CLI commands or MCP tools to navigate, inspect pages, fill forms, and verify user-requested UI changes.
---

From the skill directory, install dependencies with npm ci --prefix scripts and use installed Chrome, Brave, or Chromium. Set CHROME_PATH for a custom executable. Open a URL with node scripts/cli.js open URL. Use node scripts/cli.js snapshot to inspect the page. Use node scripts/cli.js --help for action arguments. Retain the session ID printed by open and pass it explicitly if multiple workflows share the installation.

For MCP, start node with the absolute path to scripts/mcp-server.js over stdio. Discover tools with tools/list. Pass the session ID returned by browser_open to subsequent browser tools.

Inspect the current page after navigation. Choose a unique target using the observed role, accessible name, and surrounding text. If multiple records fit the user's request, resolve the ambiguity before acting. For sign-in, let the user enter credentials directly in the visible Chromium window.

For a draft, verify the conversation and check for an existing draft before entering text. Preserve existing user edits. Verify the saved state after reload. If an action times out, inspect the current state before retrying. Close the browser session when finished.

Run python3 tests/verify-public.py . from the skill directory to test both public interfaces against the offline demo.

For an existing tab, use Node.js 22 or newer. Ask the user to enable their browser's remote debugging setting and supply the local browser WebSocket URL shown there. List tabs with browser_tabs, then use browser_attach with the intended target_id. CLI equivalents are tabs and attach. Use the returned session ID for actions. Closing an attached session disconnects the controller and leaves the tab open.
