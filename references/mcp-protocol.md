# MCP Protocol Reference for Browser Automation

## Tool Schemas (JSON Schema)

### browser_open
```json
{
  "type": "object",
  "properties": {
    "url": { "type": "string", "format": "uri" },
    "wait_until": { "type": "string", "enum": ["load", "domcontentloaded", "networkidle"], "default": "domcontentloaded" },
    "session_id": { "type": "string" }
  },
  "required": ["url"]
}
```

### browser_snapshot
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "include_text": { "type": "boolean", "default": true },
    "max_elements": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
  },
  "required": ["session_id"]
}
```

### browser_click
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "target": {
      "type": "object",
      "properties": {
        "role": { "type": "string", "enum": ["button", "link", "textbox", "checkbox", "radio", "combobox", "tab", "menuitem", "heading", "img", "generic"] },
        "name": { "type": "string" },
        "selector": { "type": "string" }
      }
    },
    "force": { "type": "boolean", "default": false }
  },
  "required": ["session_id", "target"]
}
```

### browser_type
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "text": { "type": "string" },
    "target": {
      "type": "object",
      "properties": {
        "role": { "type": "string" },
        "name": { "type": "string" },
        "selector": { "type": "string" }
      }
    }
  },
  "required": ["session_id", "text"]
}
```

### browser_press_key
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "key": { "type": "string" },
    "modifiers": { "type": "array", "items": { "type": "string", "enum": ["Control", "Shift", "Alt", "Meta"] }, "default": [] }
  },
  "required": ["session_id", "key"]
}
```

### browser_wait_for
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" },
    "condition": { "type": "string", "enum": ["load", "domcontentloaded", "networkidle", "element"] },
    "timeout_ms": { "type": "integer", "minimum": 100, "maximum": 120000, "default": 30000 },
    "element_selector": { "type": "string" }
  },
  "required": ["session_id", "condition"]
}
```

### browser_close
```json
{
  "type": "object",
  "properties": {
    "session_id": { "type": "string" }
  },
  "required": ["session_id"]
}
```

### browser_doctor
```json
{
  "type": "object",
  "properties": {}
}
```

## Response Format

All tools return:
```json
{
  "status": "completed | needs_login | ambiguous_target | outcome_unknown",
  "session_id": "string",
  "observation": "human-readable description",
  "error": "string (only on failure)",
  "elements": "array (only for snapshot)",
  "matches": "integer (only for ambiguous_target)",
  "contexts": "array (only for ambiguous_target)"
}
```

## Error Handling

- **MCP-level errors**: Transport issues, malformed requests → `isError: true` with `McpError`
- **Tool-level errors**: Returned in response body with `status: "outcome_unknown"` and `isError: true`
- **Ambiguous/Needs Login**: Not errors per se, but `isError: true` to signal agent intervention needed

## Session Lifecycle

```
1. browser_open (no session_id) → creates new session, returns session_id
2. browser_* (with session_id) → operate on existing session
3. browser_close (with session_id) → cleanup
4. TTL: 10 min inactivity → auto-cleanup
```

## Capability Negotiation

The server advertises:
```json
{
  "capabilities": {
    "tools": {}
  }
}
```

No elicitation, resources, prompts, or sampling used in v1.

## Installation for MCP Clients

### Claude Code (settings.json)
```json
{
  "mcpServers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/.claude/skills/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

### Cursor (cursor/mcp.json)
```json
{
  "mcpServers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/.claude/skills/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

### VS Code (settings.json)
```json
{
  "mcp.servers": {
    "browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/.claude/skills/browser-automation/scripts/mcp-server.js"]
    }
  }
}
```

## Testing MCP Connection

```bash
# Test stdio transport
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | node scripts/mcp-server.js

# Test doctor tool
echo '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"browser_doctor","arguments":{}}}' | node scripts/mcp-server.js
```