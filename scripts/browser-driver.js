import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { launch } from './cdp.js';

import { connectBrowser } from './existing-browser.js';
const pages = new Map();
export async function listTabs(endpoint) {
  const browser = await connectBrowser(endpoint);
  try { return {status:'completed',tabs:await browser.tabs()}; }
  finally { await browser.close(); }
}
export async function attach(endpoint,targetId) {
  const browser = await connectBrowser(endpoint);
  try {
    await browser.select(targetId);
    const sessionId=randomUUID();
    pages.set(sessionId,browser);
    return {status:'completed',sessionId,targetId};
  } catch(error) { await browser.close(); throw error; }
}
async function run(sessionId, fn) {
  try {
    const page = pages.get(sessionId);
    if (!page) throw Error('Session not found');
    return {status:'completed', sessionId, ...await fn(page)};
  } catch(error) {
    return {status:'outcome_unknown',sessionId,error:String(error)};
  }
}
function dom(page, fn, args) {
  return page.evaluate('('+fn.toString()+')('+JSON.stringify(args)+')');
}
async function wait(page, condition, timeout, selector, loader) {
  const deadline = Date.now()+timeout;
  do {
    if (!loader || (await page.command('Page.getFrameTree')).frameTree.frame.loaderId===loader) {
      if (condition==='networkidle' && page.networkIdle()) return;
      if (condition==='load' && await page.evaluate('document.readyState==="complete"')) return;
      if (condition==='domcontentloaded' && await page.evaluate('document.readyState!=="loading"')) return;
      if (condition==='element' && await dom(page,s=>!!document.querySelector(s)?.getClientRects().length,selector)) return;
    }
    await new Promise(resolve=>setTimeout(resolve,60));
  } while(Date.now()<deadline);
  throw Error('Timed out waiting for '+condition);
}
export async function open(url,{sessionId,waitUntil='domcontentloaded'}={}) {
  const fresh=!sessionId;
  if(fresh) {
    sessionId=randomUUID();
    try { pages.set(sessionId,await launch()); }
    catch(error) { return {status:'outcome_unknown',error:String(error)}; }
  }
  const result=await run(sessionId,async page=>{
    if(!['http:','https:','file:','about:'].includes(new URL(url).protocol)) throw Error('Unsupported URL');
    const nav=await page.command('Page.navigate',{url});
    if(nav.errorText) throw Error(nav.errorText);
    await wait(page,waitUntil,30000,null,nav.loaderId);
    return {url:await page.evaluate('location.href'),observation:'Page opened'};
  });
  if(fresh && result.status!=='completed') await close(sessionId);
  return result;
}
// Runs inside the document. All caller-provided arguments are serialized as data.
function inspect({target, action, includeText=true, maxElements=100, force=false}) {
  const rows=[];
  const roles={BUTTON:'button',A:'link',TEXTAREA:'textbox',INPUT:'textbox',SELECT:'combobox'};
  function selector(el) {
    if(el.id) return '#'+CSS.escape(el.id);
    const parts=[];
    for(let n=el;n&&n!==document.documentElement;n=n.parentElement) {
      const peers=[...n.parentElement.children].filter(x=>x.localName===n.localName);
      parts.unshift(n.localName+':nth-of-type('+(peers.indexOf(n)+1)+')');
    }
    return 'html > '+parts.join(' > ');
  }
  for(const el of document.querySelectorAll(target?.selector||'body *')) {
    const role=el.getAttribute('role')||roles[el.tagName]||'generic';
    if(target?.role && role!==target.role) continue;
    if(!el.getClientRects().length || getComputedStyle(el).visibility==='hidden') continue;
    const name=el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.placeholder||(includeText?el.innerText?.trim():'')||'';
    if(target?.name && name!==target.name) continue;
    if(!target && role==='generic' && !name) continue;
    rows.push({el,role,name});
    if(!target && rows.length>=maxElements) break;
  }
  if(!target) return {elements:rows.map(({el,role,name},index)=>({index,role,name:name.slice(0,160),selector:selector(el),context:el.closest('li,tr,article,dialog')?.innerText?.slice(0,120)||''}))};
  if(rows.length!==1) return {status:rows.length?'ambiguous_target':'outcome_unknown',matches:rows.length,observation:'Expected one matching element'};
  const el=rows[0].el;
  if(action==='click' && document.querySelector('input[type=password]')?.getClientRects().length) return {status:'needs_login'};
  el.scrollIntoView({block:'center',behavior:'instant'});
  if(action==='fill') {
    if(!(el.isContentEditable || el.matches('input,textarea')) || el.readOnly || el.disabled) throw Error('Target is not editable');
    el.focus();
    if(el.select) el.select();
    else {const range=document.createRange();range.selectNodeContents(el);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);}
    return {};
  }
  const r=el.getBoundingClientRect(), x=r.x+r.width/2,y=r.y+r.height/2;
  if(!force && (el.matches(':disabled') || !el.contains(document.elementFromPoint(x,y)))) throw Error('Target is disabled or obscured');
  return {x,y};
}
export function extractLinks(id, query = '') {
  return run(id, page => dom(page, search => {
    const needle = search.trim().toLowerCase();
    const links = [];
    for (const anchor of document.querySelectorAll('a[href]')) {
      const title = (anchor.getAttribute('aria-label') || anchor.textContent.trim() ||
        anchor.title || anchor.querySelector('img[alt]')?.alt || '').trim();
      const url = anchor.href;
      if (typeof url !== 'string') continue;
      if (title.toLowerCase().includes(needle) || url.toLowerCase().includes(needle)) {
        if (links.length === 100) return {links, truncated: true};
        links.push({title, url});
      }
    }
    return {links, truncated: false};
  }, query));
}
export function snapshot(id,options={}) {return run(id,page=>dom(page,inspect,options));}
export function click(id,target,{force=false}={}) {
  return run(id,async page=>{
    const point=await dom(page,inspect,{target,action:'click',force});
    if(point.status) return point;
    for(const type of ['mousePressed','mouseReleased']) await page.command('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  });
}
export function type(id,text,target={selector:':focus'}) {
  return run(id,async page=>{
    const result=await dom(page,inspect,{target,action:'fill'});
    if(result.status) return result;
    await page.command('Input.insertText',{text});
  });
}
export function pressKey(id,key,modifiers=[]) {
  return run(id,async page=>{
    const flags={Alt:1,Control:2,Meta:4,Shift:8};
    const codes={Enter:13,Tab:9,Escape:27,Backspace:8,Delete:46,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Home:36,End:35,' ':32};
    const mask=modifiers.reduce((n,m)=>n|(flags[m]||0),0);
    const virtual=codes[key]||(key.length===1?key.toUpperCase().charCodeAt(0):0);
    const args={key,modifiers:mask,windowsVirtualKeyCode:virtual};
    const text=key==='Enter'?'\r':key.length===1?key:'';
    await page.command('Input.dispatchKeyEvent',{...args,type:'keyDown',text:mask&7?'':text});
    await page.command('Input.dispatchKeyEvent',{...args,type:'keyUp'});
  });
}
export function waitFor(id,condition,timeout=30000,selector) {return run(id,page=>wait(page,condition,timeout,selector));}
export function scroll(id,options={}) {
  return run(id,page=>dom(page,({selector,direction='down',amount=500})=>{
    const e=selector?document.querySelector(selector):document.scrollingElement;
    if(!e) throw Error('Scroll target missing');
    e.scrollTop=direction==='top'?0:direction==='bottom'?e.scrollHeight:e.scrollTop+(direction==='up'?-amount:amount);
  },options));
}
export function screenshot(id,{path='screenshot-'+Date.now()+'.png',fullPage=false,selector}={}) {
  return run(id,async page=>{
    let clip;
    if(selector) clip=await dom(page,s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};},selector);
    else if(fullPage) clip={...(await page.command('Page.getLayoutMetrics')).cssContentSize,scale:1};
    const {data}=await page.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
    await writeFile(path,Buffer.from(data,'base64'));
    return {path};
  });
}
export async function close(id) {
  const p=pages.get(id);pages.delete(id);if(p) await p.close();
  return {status:'completed',sessionId:id,observation:'Session closed'};
}
export async function shutdown(){await Promise.all([...pages.keys()].map(close));}
export async function doctor(){
  const result=await open('about:blank');
  if(result.status==='completed') await close(result.sessionId);
  return {...result,chromium_available:result.status==='completed',test_page_load:result.status==='completed'?'ok':'failed'};
}
export const actions={open,snapshot,click,type,pressKey,waitFor,scroll,screenshot,close,doctor};
