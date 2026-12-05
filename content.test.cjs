const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const geometry = readFileSync('geometry.js', 'utf8');
const content = readFileSync('content.js', 'utf8');

function mock() {
  let frames = new Map(), next = 0, calls = [], data = {}, docEvents = {};
  const context = {fillRect() {}, drawImage(...args) { calls.push(args); }};
  class El {
    constructor() { this.children=[]; this.events={}; this.attrs={}; this.style={}; }
    append(...nodes) { for (const el of nodes) { el.remove(); el.parentElement=this; this.children.push(el); } }
    remove() { if(this.parentElement) { const p=this.parentElement; p.children=p.children.filter(x=>x!==this); this.parentElement=null; } }
    addEventListener(name,fn){ this.events[name]=fn; }
    setAttribute(k,v){ this.attrs[k]=v; }
    getAttribute(k){ return this.attrs[k] ?? null; }
    removeAttribute(k){ delete this.attrs[k]; }
    toggleAttribute(k,on){ if(on) this.attrs[k]=''; else delete this.attrs[k]; }
    getContext(){ return context; }
    contains(el){ return this.children.some(x=>x===el||x.contains(el)); }
    setPointerCapture(){}
    focus(){}
  }
  const video = new El();
  Object.assign(video, {videoWidth:1600,videoHeight:900,currentTime:1,readyState:3,isConnected:true,muted:false,volume:.7,paused:false});
  video.getBoundingClientRect=()=>({left:0,top:0,right:800,bottom:450,width:800,height:450});
  video.play=()=>assert.fail('must not play or modify original media');
  video.pause=()=>assert.fail('must not pause original media');
  const html=new El(), document={
    documentElement:html, createElement:()=>new El(), getElementById:id=>html.children.find(x=>x.id===id),
    querySelectorAll:()=>[video], addEventListener(k,fn){docEvents[k]=fn;}, removeEventListener(k){delete docEvents[k];},
  };
  const location={pathname:'/sample_channel'};
  const env=vm.createContext({
    document,location,innerWidth:1200,innerHeight:800,devicePixelRatio:1,
    getComputedStyle:()=>({visibility:'visible',display:'block',objectFit:'contain'}),
    requestAnimationFrame:fn=>{frames.set(++next,fn); return next;},
    cancelAnimationFrame:id=>frames.delete(id),setTimeout(){},
    chrome:{runtime:{id:'test',onMessage:{addListener(){}}},storage:{local:{
      async set(value){ Object.assign(data,value); },
      async get(keys){ return Object.fromEntries(keys.map(key=>[key,data[key]])); },
    }}},
  });
  vm.runInContext(geometry,env); vm.runInContext(content,env);
  const run=command=>env.__twitchWipeController.run(command);
  function tick(){ const work=[...frames.values()]; frames.clear(); for(const run of work)run(); }
  const layer=()=>document.getElementById('tws-layer');
  function pointer(x,y){ return {clientX:x,clientY:y,pointerId:1,isPrimary:true,button:0,preventDefault(){},stopPropagation(){}}; }
  function select(commit=true){ const surface=layer().children[1]; surface.events.pointerdown(pointer(550,280)); surface.events.pointermove(pointer(780,440)); surface.events.pointerup(pointer(780,440)); if(commit) layer().children[5].children[1].events.click(); }
  return {run,tick,layer,select,video,calls,data,location,pointer,docEvents,document,El};
}

test('toolbar opens a compact player menu, selects a crop, swaps, masks and restores', async () => {
  const p=mock();
  assert.equal((await p.run('status')).mode,'off'); assert.equal(p.layer(),undefined);
  assert.equal((await p.run('toggle')).mode,'select'); p.tick();
  assert.equal(p.layer().children.length,6);
  const menu=p.layer().children[5];
  assert.equal(menu.children[1].disabled,true);
  p.select(false); p.tick();
  assert.equal((await p.run('status')).mode,'select');
  assert.equal(menu.children[1].disabled,false);
  assert.equal(p.calls.length,0);
  menu.children[1].events.click(); p.tick();
  assert.equal(menu.children[0].hidden,true); // no persistent status label
  assert.equal(menu.children[1].hidden,true);
  assert.equal((await p.run('status')).mode,'swap');
  assert.equal(p.layer().children[0].hidden,false);
  assert.equal(p.calls.length,2);
  assert.equal(p.calls[0][0],p.video); assert.equal(p.calls[1][0],p.video);
  assert.deepEqual(p.calls[0].slice(1,5).map(Math.round),[1100,560,460,320]);
  menu.children[3].events.click(); assert.equal((await p.run('status')).mask,true);
  p.tick(); assert.equal(p.calls.length,4);
  menu.children[4].events.click(); assert.equal((await p.run('status')).mode,'off');
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
  assert.equal(p.layer(),undefined);
  p.tick(); assert.equal(p.calls.length,4);
  assert.equal(p.video.volume,.7); assert.equal(p.video.muted,false); assert.equal(p.video.paused,false);
});
test('a saved crop can be reused and navigation clears the overlay', async () => {
  const p=mock();
  await p.run('select'); p.tick(); p.select();
  assert.ok(p.data['crop:sample_channel']);
  assert.equal((await p.run('restore')).mode,'off');
  let status=await p.run('status');
  assert.equal(status.hasCrop,true); assert.equal(p.layer(),undefined);
  assert.equal((await p.run('swap')).mode,'swap');
  p.location.pathname='/other_channel'; p.tick();
  assert.equal(p.layer(),undefined);
  assert.equal((await p.run('status')).hasCrop,false);
});
test('moving the inset saves it; the popup reset restores bottom-right', async () => {
  const p=mock();
  await p.run('select'); p.tick(); p.select(); p.tick();
  let handle=p.layer().children[3], before=parseFloat(handle.style.left);
  handle.events.pointerdown(p.pointer(680,330));
  handle.events.pointermove(p.pointer(200,150));
  handle.events.pointerup(p.pointer(200,150)); p.tick();
  assert.ok(parseFloat(handle.style.left)<before);
  assert.ok(p.data['inset:sample_channel'].x<1);
  await p.run('restore'); await p.run('swap'); p.tick();
  handle=p.layer().children[3];
  assert.ok(parseFloat(handle.style.left)<before);
  await p.run('reset-position'); p.tick();
  assert.equal(p.data['inset:sample_channel'].x,1);
  assert.equal(parseFloat(handle.style.left),before);
});
test('theater resizes the overlay; native control strip can take input without the canvas covering it', async()=>{
  const p=mock();
  await p.run('select'); p.tick(); p.select(); p.tick();
  const root=p.layer(), [canvas,surface,,handle]=root.children;
  assert.equal(root.style.width,'800px');
  assert.equal(surface.style.bottom,'68px');
  p.video.getBoundingClientRect=()=>({left:20,top:30,right:1044,bottom:606,width:1024,height:576});
  p.docEvents.pointermove({clientX:970,clientY:580}); p.tick();
  assert.equal(root.style.width,'1024px');
  assert.equal(canvas.style.clipPath,'inset(0 0 68px 0)');
  assert.equal(p.video.getAttribute('data-tws-black-source'),'');
  assert.ok(parseFloat(handle.style.top)+parseFloat(handle.style.height)<=576-68);
  p.docEvents.pointermove({clientX:1120,clientY:100}); p.tick();
  assert.equal(canvas.style.clipPath,'');
  p.document.activeElement={closest:()=>({})}; p.tick();
  assert.equal(canvas.style.clipPath,'inset(0 0 68px 0)');
});
test('container fullscreen retains swap and video-only fullscreen temporarily exposes native video', async()=>{
  const p=mock(); await p.run('select'); p.tick(); p.select(); p.tick();
  const root=p.layer(), fullscreen=new p.El();
  fullscreen.append(p.video); p.document.fullscreenElement=fullscreen; p.tick();
  assert.equal(root.parentElement,fullscreen); assert.equal(root.hidden,false);
  p.docEvents.keydown({key:'Escape'}); assert.equal((await p.run('status')).mode,'swap');
  p.document.fullscreenElement=p.video; p.tick();
  assert.equal(root.hidden,true);
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
  p.document.fullscreenElement=null; p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),'');
  assert.equal(p.layer(),root); assert.equal(root.hidden,false);
  assert.equal((await p.run('status')).mode,'swap');
});

test('native player settings popover temporarily reveals Twitch without disabling swap', async()=>{
  const p=mock(); await p.run('select'); p.tick(); p.select(); p.tick();
  const [canvas,surface,,handle]=p.layer().children;
  let visible=true;
  const panel={closest:()=>null,getClientRects:()=>visible?[{}]:[]};
  p.video.closest=()=>({querySelectorAll:()=>[panel]});
  p.tick(); assert.equal(canvas.hidden,true); assert.equal(handle.hidden,true); assert.equal(surface.hidden,true);
  assert.equal((await p.run('status')).mode,'swap');
  visible=false; p.tick(); assert.equal(canvas.hidden,false); assert.equal(handle.hidden,false);
});
test('resize grip remains within the player and restores its saved size by channel',async()=>{
  const p=mock(); await p.run('select'); p.tick(); p.select(); p.tick();
  const [, , , handle, grip]=p.layer().children;
  const width=parseFloat(handle.style.width), x=parseFloat(grip.style.left), y=parseFloat(grip.style.top);
  grip.events.pointerdown(p.pointer(x+10,y+10));
  grip.events.pointermove(p.pointer(x-100,y-55));
  grip.events.pointerup(p.pointer(x-100,y-55)); p.tick();
  assert.ok(parseFloat(handle.style.width)>width);
  assert.ok(p.data['inset-size:sample_channel']>.32);
  await p.run('restore'); await p.run('swap'); p.tick();
  const [, , , reopened, nextGrip]=p.layer().children;
  assert.ok(parseFloat(reopened.style.width)>width);
  nextGrip.events.keydown({key:'Home',preventDefault(){},stopPropagation(){}}); p.tick();
  assert.equal(parseFloat(reopened.style.width),width);
  assert.equal(p.data['inset-size:sample_channel'],.32);
});

test('a Twitch settings menu temporarily hides the on-player toolbar too',async()=>{
  const p=mock(); await p.run('toggle'); p.tick(); p.select(); p.tick();
  const controls=p.layer().children[5];
  const flyout={closest:()=>null,getClientRects:()=>[{}]};
  p.video.closest=()=>({querySelectorAll:()=>[flyout]}); p.tick();
  assert.equal(controls.hidden,true);
  p.video.closest=()=>null; p.tick();
  assert.equal(controls.hidden,false);
});

test('source styling is scoped to a rendered swap and clears during a native settings menu or crop reselection',async()=>{
  const p=mock(); await p.run('toggle'); p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
  p.select(); p.tick(); assert.equal(p.video.getAttribute('data-tws-black-source'),'');
  const flyout={closest:()=>null,getClientRects:()=>[{}]};
  p.video.closest=()=>({querySelectorAll:()=>[flyout]}); p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
  p.video.closest=()=>null; p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),'');
  await p.run('select');
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
});

test('browse and VOD routes cannot overwrite a live channel crop', async()=>{
  const p=mock(); await p.run('toggle'); p.tick(); p.select(); p.tick();
  p.location.pathname='/sample_channel/videos'; p.tick();
  assert.equal(p.layer(),undefined);
  assert.equal((await p.run('toggle')).mode,'off');
  p.location.pathname='/videos/1234';
  assert.equal((await p.run('toggle')).hasCrop,false);
  assert.deepEqual(Object.keys(p.data),['crop:sample_channel']);
});
test('an unexpected rendering error removes the filter and the overlay', async()=>{
  const p=mock(); await p.run('toggle'); p.tick(); p.select(); p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),'');
  p.video.getBoundingClientRect=()=>{throw new Error('detached video');};
  p.tick();
  assert.equal(p.video.getAttribute('data-tws-black-source'),null);
  assert.equal(p.layer(),undefined);
});
