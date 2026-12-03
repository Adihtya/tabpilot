// Connect only to the browser endpoint the user selected on this machine.
export async function connectBrowser(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== 'ws:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) ||
      !url.port || !url.pathname.startsWith('/devtools/browser/') || url.username || url.password) {
    throw Error('Supply a loopback browser WebSocket URL from the remote debugging settings.');
  }
  const socket = new WebSocket(url);
  const pending = new Map();
  let sequence = 0;
  let sessionId;
  const inflight = new Set();
  let lastNetwork = Date.now();
  await new Promise((resolve,reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error('Connection timed out. Check the browser approval prompt.')); },45000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); },{once:true});
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('Connection refused. Check the endpoint and browser approval.')); },{once:true});
  });
  socket.addEventListener('message', ({data}) => {
    const msg = JSON.parse(data);
    const request = pending.get(msg.id);
    if (request) {
      if (msg.error) request.reject(Error(msg.error.message));
      else request.resolve(msg.result);
    }
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Network.requestWillBeSent') { inflight.add(msg.params.requestId); lastNetwork=Date.now(); }
    if (['Network.loadingFinished','Network.loadingFailed'].includes(msg.method)) { inflight.delete(msg.params.requestId); lastNetwork=Date.now(); }
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(Error('Browser disconnected'));
  });
  async function command(method,params={}) {
    const id=++sequence;
    let timer;
    try {
      return await new Promise((resolve,reject) => {
        timer=setTimeout(()=>reject(Error(method+' timed out')),15000);
        pending.set(id,{resolve,reject});
        socket.send(JSON.stringify({id,method,params,sessionId}));
      });
    } finally { clearTimeout(timer); pending.delete(id); }
  }
  const close = async () => { socket.close(); };
  return {
    close, command, networkIdle:()=>!inflight.size && Date.now()-lastNetwork>=500,
    async tabs() {
      const {targetInfos}=await command('Target.getTargets');
      return targetInfos.filter(t=>t.type==='page').map(({targetId,title,url})=>({targetId,title,url}));
    },
    async select(targetId) {
      if (!(await this.tabs()).some(t=>t.targetId===targetId)) throw Error('Selected tab is no longer available');
      ({sessionId}=await command('Target.attachToTarget',{targetId,flatten:true}));
      await command('Network.enable');
    },
    async evaluate(expression) {
      const response=await command('Runtime.evaluate',{expression,returnByValue:true});
      if(response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || 'Evaluation failed');
      return response.result.value;
    }
  };
}
