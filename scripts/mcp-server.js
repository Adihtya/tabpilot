/**
 * MCP Server for Browser Automation Skill
 * Exposes 7 tools via stdio: browser_open, browser_snapshot, browser_click, browser_type, browser_press_key, browser_wait_for, browser_close, browser_doctor
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError
} from '@modelcontextprotocol/sdk/types.js';
import * as driver from './browser-driver.js';

const server = new Server(
  { name: 'browser-automation', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// Tool definitions
const TOOLS = [
  {
    name: 'browser_extract_links',
    description: 'Return up to 100 page links with titles and absolute URLs. Optionally filter by case-insensitive text in the title or URL.',
    inputSchema: {
      type: 'object',
      properties: { session_id: { type: 'string' }, query: { type: 'string' } },
      required: ['session_id']
    }
  },
  {name:'browser_tabs',description:'List existing tabs at an explicitly selected local browser endpoint',inputSchema:{type:'object',properties:{endpoint:{type:'string'}},required:['endpoint']}},
  {name:'browser_attach',description:'Attach to the selected existing tab; close disconnects the controller',inputSchema:{type:'object',properties:{endpoint:{type:'string'},target_id:{type:'string'}},required:['endpoint','target_id']}},
  {
    name: 'browser_open',
    description: 'Open a URL in the browser and wait for load',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to navigate to' },
        wait_until: { type: 'string', enum: ['load', 'domcontentloaded', 'networkidle'], default: 'domcontentloaded' },
        session_id: { type: 'string', description: 'Optional existing session ID' }
      },
      required: ['url']
    }
  },
  {
    name: 'browser_snapshot',
    description: 'Get a compact list of interactive elements on the page',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Active session ID' },
        include_text: { type: 'boolean', default: true },
        max_elements: { type: 'number', default: 50 }
      },
      required: ['session_id']
    }
  },
  {
    name: 'browser_click',
    description: 'Click an element by role/name or CSS selector',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Active session ID' },
        target: {
          type: 'object',
          properties: {
            role: { type: 'string', description: 'ARIA role (button, link, textbox, etc.)' },
            name: { type: 'string', description: 'Accessible name or visible text' },
            selector: { type: 'string', description: 'CSS selector fallback' }
          },
          required: []
        },
        force: { type: 'boolean', default: false }
      },
      required: ['session_id', 'target']
    }
  },
  {
    name: 'browser_type',
    description: 'Type text into an element',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Active session ID' },
        text: { type: 'string', description: 'Text to type' },
        target: {
          type: 'object',
          properties: {
            role: { type: 'string' },
            name: { type: 'string' },
            selector: { type: 'string' }
          },
          required: []
        }
      },
      required: ['session_id', 'text']
    }
  },
  {
    name: 'browser_press_key',
    description: 'Press a key or key combination',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Active session ID' },
        key: { type: 'string', description: 'Key to press (Enter, Tab, Escape, ArrowDown, etc.)' },
        modifiers: { type: 'array', items: { type: 'string' }, default: [] }
      },
      required: ['session_id', 'key']
    }
  },
  {
    name: 'browser_wait_for',
    description: 'Wait for a page state or element',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Active session ID' },
        condition: { type: 'string', enum: ['load', 'domcontentloaded', 'networkidle', 'element'] },
        timeout_ms: { type: 'number', default: 30000 },
        element_selector: { type: 'string', description: 'Required when condition is "element"' }
      },
      required: ['session_id', 'condition']
    }
  },
  {
    name: 'browser_close',
    description: 'Close a browser session',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'Session ID to close' }
      },
      required: ['session_id']
    }
  },
  {
    name: 'browser_doctor',
    description: 'Check if Playwright and Chromium are installed and working',
    inputSchema: { type: 'object', properties: {} }
  }
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let result;

    switch (name) {
      case 'browser_tabs':
        result = await driver.listTabs(args.endpoint);
        break;
      case 'browser_attach':
        result = await driver.attach(args.endpoint,args.target_id);
        break;
      case 'browser_open':
        result = await driver.open(args.url, { waitUntil: args.wait_until, sessionId: args.session_id });
        break;

      case 'browser_extract_links':
        result = await driver.extractLinks(args.session_id, args.query);
        break;

      case 'browser_snapshot':
        result = await driver.snapshot(args.session_id, { includeText: args.include_text, maxElements: args.max_elements });
        break;

      case 'browser_click':
        result = await driver.click(args.session_id, args.target, { force: args.force });
        break;

      case 'browser_type':
        result = await driver.type(args.session_id, args.text, args.target);
        break;

      case 'browser_press_key':
        result = await driver.pressKey(args.session_id, args.key, args.modifiers || []);
        break;

      case 'browser_wait_for':
        result = await driver.waitFor(args.session_id, args.condition, args.timeout_ms, args.element_selector);
        break;

      case 'browser_close':
        result = await driver.close(args.session_id);
        break;

      case 'browser_doctor':
        result = await driver.doctor();
        break;

      case 'browser_scroll':
        result = await driver.scroll(args.session_id, { direction: args.direction, amount: args.amount, selector: args.selector });
        break;

      case 'browser_screenshot':
        result = await driver.screenshot(args.session_id, { path: args.path, fullPage: args.full_page, selector: args.selector });
        break;

      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }

    // Format response
    const isError = result.status === 'outcome_unknown' || result.status === 'ambiguous_target' || result.status === 'needs_login';
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      isError
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ status: 'outcome_unknown', error: String(error) }, null, 2) }],
      isError: true
    };
  }
});

// Start server
const transport = new StdioServerTransport();
server.onclose = () => { void driver.shutdown(); };
await server.connect(transport);
process.stdin.once('end', () => { void server.close(); });
console.error('Browser Automation MCP server running on stdio');