// Start once. Send one JSON command per line on stdin.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export async function launch() {
const candidates = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Brave Browser.app/Contents/MacOS/Brave Browser','/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean);
let executable;
for (const path of candidates) { try { await access(path); executable=path; break; } catch {} }
if(!executable) throw Error('Set CHROME_PATH to an installed Chromium browser');
const profile = await mkdtemp(join(tmpdir(), 'browser-control-'));
const flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'];
if (process.env.BROWSER_HEADLESS === '1') flags.unshift('--headless');
const chrome = spawn(executable, flags, { stdio: ['ignore','ignore','inherit','pipe','pipe'] });
const pending = new Map();
let sequence = 0;
let buffer = '';
let sessionId;
const inflight = new Set();
let lastNetwork=Date.now();
const exited = new Promise(resolve => chrome.once('close', resolve));
function disconnect() {
  for (const request of pending.values()) request.reject(Error('Browser disconnected'));
  pending.clear();
}
chrome.once('error', disconnect);
chrome.once('close', disconnect);
chrome.stdio[3].on('error', disconnect);
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data', chunk => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const msg = JSON.parse(buffer.slice(0,end));
    buffer = buffer.slice(end + 1);
    if(msg.sessionId === sessionId && msg.method === 'Network.requestWillBeSent') {
      inflight.add(msg.params.requestId); lastNetwork=Date.now();
    }
    if(msg.sessionId === sessionId && ['Network.loadingFinished','Network.loadingFailed'].includes(msg.method)) {
      inflight.delete(msg.params.requestId); lastNetwork=Date.now();
    }
    const request = pending.get(msg.id);
    if (!request) continue;
    pending.delete(msg.id);
    if (msg.error) request.reject(Error(msg.error.message));
    else request.resolve(msg.result);
  }
});

async function command(method, params = {}, target = sessionId) {
  const id = ++sequence;
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error(method + ' timed out')), 15000);
      pending.set(id, {resolve, reject});
      chrome.stdio[3].write(JSON.stringify({id, method, params, sessionId:target}) + '\0');
    });
  } finally {
    clearTimeout(timer);
    pending.delete(id);
  }
}

async function evaluate(expression) {
  const result = await command('Runtime.evaluate', {expression, returnByValue:true});
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Page evaluation failed');
  return result.result.value;
}

async function close() {
  chrome.kill();
  await exited;
  await rm(profile,{recursive:true,force:true});
}
try {
  const {targetInfos} = await command('Target.getTargets');
  const page = targetInfos.find(target => target.type === 'page') || await command('Target.createTarget', {url:'about:blank'});
  ({sessionId} = await command('Target.attachToTarget', {targetId:page.targetId, flatten:true}));
  await command('Network.enable');
  return {command,evaluate,close,networkIdle:()=>inflight.size===0 && Date.now()-lastNetwork>=500};
} catch(error) { await close(); throw error; }
}
