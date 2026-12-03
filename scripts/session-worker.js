import net from 'node:net';
import { mkdir, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as driver from './browser-driver.js';

export function directory(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid session ID');
  return join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'browser-session-' + id);
}

if (process.send) {
  process.once('message', async ({url, waitUntil, endpoint, targetId}) => {
    let folder;
    try {
      const opened = endpoint ? await driver.attach(endpoint,targetId) : await driver.open(url, {waitUntil});
      if (opened.status !== 'completed') throw Error(opened.error || opened.observation);
      const id = opened.sessionId;
      folder = directory(id);
      await mkdir(folder, {mode: 0o700});
      const methods = new Set(['snapshot','click','type','pressKey','waitFor','scroll','screenshot','close']);
      let idle;
      async function shutdown() {
        clearTimeout(idle);
        server.close();
        await driver.shutdown();
        await rm(folder, {recursive:true, force:true});
      }
      function resetTimer() {
        clearTimeout(idle);
        idle = setTimeout(shutdown, 600000);
      }
      const server = net.createServer(socket => {
        socket.on('error', () => {});
        createInterface({input:socket}).once('line', async line => {
          try {
            const {method,args} = JSON.parse(line);
            if (!methods.has(method)) throw Error('Unsupported action');
            resetTimer();
            const result = await driver[method](id, ...args);
            socket.end(JSON.stringify(result));
            if (method === 'close') await shutdown();
          } catch (error) {
            socket.end(JSON.stringify({status:'outcome_unknown',error:String(error)}));
          }
        });
      });
      server.listen(join(folder,'control'), () => {
        resetTimer();
        process.send(opened, () => process.disconnect());
      });
    } catch (error) {
      await driver.shutdown();
      process.send({status:'outcome_unknown',error:String(error)}, () => process.disconnect());
    }
  });
}
