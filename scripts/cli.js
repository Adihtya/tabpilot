#!/usr/bin/env node
/**
 * CLI for Browser Automation Skill
 * Direct command-line invocation for agents without MCP support
 * Sessions persist across CLI invocations via a session file
 */

import { fork } from 'node:child_process';
import net from 'node:net';
import { directory } from './session-worker.js';
import { doctor, shutdown, listTabs } from './browser-driver.js';

function openBrowser(message) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./session-worker.js', import.meta.url), [], {
      detached:true, stdio:['ignore','ignore','ignore','ipc']
    });
    child.once('error', reject);
    child.once('exit', code => reject(Error('Worker exited: ' + code)));
    child.once('message', result => { child.unref(); resolve(result); });
    child.send(message);
  });
}

function request(method, id, ...args) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(directory(id) + '/control');
    let response = '';
    socket.setEncoding('utf8');
    socket.once('connect', () => socket.write(JSON.stringify({method,args}) + '\n'));
    socket.on('data', chunk => response += chunk);
    socket.once('error', reject);
    socket.once('end', () => {
      try { resolve(JSON.parse(response)); } catch (error) { reject(error); }
    });
  });
}
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { readFileSync, writeFileSync, existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SESSION_FILE = resolve(__dirname, '.session-id');

function getSessionId() {
  if (existsSync(SESSION_FILE)) {
    return readFileSync(SESSION_FILE, 'utf-8').trim();
  }
  return null;
}

function setSessionId(sessionId) {
  writeFileSync(SESSION_FILE, sessionId);
}

function clearSessionId() {
  if (existsSync(SESSION_FILE)) {
    writeFileSync(SESSION_FILE, '');
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  if (['click','type','press','wait','scroll','screenshot'].includes(command)
      && !/^[a-f0-9-]{36}$/.test(args[1] || '')) args.splice(1, 0, getSessionId());

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    process.exit(0);
  }

  try {
    let result;

    switch (command) {
      case 'tabs':
        result = await listTabs(args[1] || process.env.BROWSER_WS_ENDPOINT);
        break;
      case 'attach':
        if (!args[1]) throw Error('Usage: attach <targetId> [browserWebSocketURL]');
        result = await openBrowser({targetId:args[1],endpoint:args[2] || process.env.BROWSER_WS_ENDPOINT});
        if (result.sessionId) setSessionId(result.sessionId);
        break;
      case 'open': {
        const url = args[1];
        const waitUntil = args[2] || 'domcontentloaded';
        if (!url) throw new Error('Usage: cli.js open <url> [waitUntil]');
        result = await openBrowser({url, waitUntil});
        if (result.sessionId) setSessionId(result.sessionId);
        break;
      }

      case 'snapshot': {
        const sessionId = args[1] || getSessionId();
        if (!sessionId) throw new Error('Usage: cli.js snapshot [sessionId]');
        result = await request('snapshot', sessionId);
        break;
      }

      case 'click': {
        const sessionId = args[1] || getSessionId();
        const targetArg = args[2];
        if (!sessionId || !targetArg) throw new Error('Usage: cli.js click [sessionId] <targetJson>');
        const target = JSON.parse(targetArg);
        result = await request('click', sessionId, target);
        break;
      }

      case 'type': {
        const sessionId = args[1] || getSessionId();
        const text = args[2];
        const targetArg = args[3];
        if (!sessionId || !text) throw new Error('Usage: cli.js type [sessionId] <text> [targetJson]');
        const target = targetArg ? JSON.parse(targetArg) : undefined;
        result = await request('type', sessionId, text, target);
        break;
      }

      case 'press': {
        const sessionId = args[1] || getSessionId();
        const key = args[2];
        const modifiers = args[3] ? JSON.parse(args[3]) : [];
        if (!sessionId || !key) throw new Error('Usage: cli.js press [sessionId] <key> [modifiersJson]');
        result = await request('pressKey', sessionId, key, modifiers);
        break;
      }

      case 'wait': {
        const sessionId = args[1] || getSessionId();
        const condition = args[2];
        const timeout = args[3] ? parseInt(args[3]) : 30000;
        const selector = args[4];
        if (!sessionId || !condition) throw new Error('Usage: cli.js wait [sessionId] <condition> [timeout] [selector]');
        result = await request('waitFor', sessionId, condition, timeout, selector);
        break;
      }

      case 'scroll': {
        const sessionId = args[1] || getSessionId();
        const direction = args[2] || 'down';
        const amount = args[3] ? parseInt(args[3]) : 500;
        const selector = args[4];
        if (!sessionId) throw new Error('Usage: cli.js scroll [sessionId] [direction] [amount] [selector]');
        result = await request('scroll', sessionId, { direction, amount, selector });
        break;
      }

      case 'screenshot': {
        const sessionId = args[1] || getSessionId();
        const path = args[2];
        const fullPage = args[3] === 'true';
        const selector = args[4];
        if (!sessionId) throw new Error('Usage: cli.js screenshot [sessionId] [path] [fullPage] [selector]');
        result = await request('screenshot', sessionId, { path, fullPage, selector });
        break;
      }

      case 'close': {
        const sessionId = args[1] || getSessionId();
        if (!sessionId) throw new Error('Usage: cli.js close [sessionId]');
        result = await request('close', sessionId);
        clearSessionId();
        break;
      }

      case 'doctor': {
        result = await doctor();
        await shutdown();
        result.status = result.test_page_load === "ok" ? "completed" : "outcome_unknown";
        break;
      }

      case 'session': {
        // Show current session
        const sessionId = getSessionId();
        result = { status: 'completed', sessionId: sessionId || 'none', observation: sessionId ? `Active session: ${sessionId}` : 'No active session' };
        break;
      }

      default:
        throw new Error(`Unknown command: ${command}`);
    }

    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === 'completed' ? 0 : 1);
  } catch (error) {
    console.error(JSON.stringify({ status: 'outcome_unknown', error: String(error) }, null, 2));
    process.exit(1);
  }
}

function printHelp() {
  console.log(`
Browser Automation CLI

Usage: node cli.js <command> [args...]

Sessions: The CLI persists the session ID in .session-id so you can omit [sessionId] after the first command.

Commands:
  tabs [browserWebSocketURL]       List existing tabs
  attach <targetId> [browserWebSocketURL]  Connect to an existing tab
  open <url> [waitUntil]           Navigate to URL (waitUntil: load|domcontentloaded|networkidle)
  snapshot [sessionId]             Get interactive elements
  click [sessionId] <targetJson>   Click element (target: {role, name, selector})
  type [sessionId] <text> [target] Type text into element
  press [sessionId] <key> [mods]   Press key (mods: JSON array e.g. '["Control"]')
  wait [sessionId] <condition> [timeout] [selector]  Wait for state
  scroll [sessionId] [dir] [amt] [selector]  Scroll page/element (dir: up|down|top|bottom)
  screenshot [sessionId] [path] [fullPage] [selector]  Take screenshot
  close [sessionId]                Close session
  session                          Show current session ID
  doctor                           Check installation

Examples:
  node cli.js open "https://gmail.com"
  node cli.js snapshot
  node cli.js click '{"role":"button","name":"Reply"}'
  node cli.js type "Hello world" '{"role":"textbox","name":"Message"}'
  node cli.js press "Enter" '["Control"]'
  node cli.js wait "networkidle"
  node cli.js scroll "down" 1000
  node cli.js screenshot "shot.png" "true"
  node cli.js close
  node cli.js doctor
`);
}

main();