(() => {
  'use strict';
  if (globalThis.__twitchWipeController) return;
  const {rect, contain, fit, selection, valid, toPixels, intersect, validPosition, movePosition, inset, centeredWipe, DEFAULT_INSET_SCALE, validScale, boundScale, resizeScale} = globalThis.__twitchWipeGeometry;
  let video, root, surface, box, canvas, ctx, crop, drag, scene, mask = false, pointer, error = '';
  let frame = 0, generation = 0, channel = '', lastPaint = '';
  let position, insetHandle, insetDrag, insetTravel, lastPointerAt = 0;
  let tools, swapButton, pickButton, maskButton, tip;
  let insetScale, resizeGrip, resizeDrag, resizeUnit;
  const nonChannelRoutes = new Set(['directory','downloads','inventory','search','settings','subscriptions','turbo','videos','wallet','drops','login','signup']);
  function getChannel() {
    const match=/^\/([a-z0-9_]{1,25})\/?$/i.exec(location.pathname);
    const name=match?.[1].toLowerCase();
    return name && !nonChannelRoutes.has(name) ? name : '';
  }
  const key = () => 'crop:' + channel;
  const positionKey = () => 'inset:' + channel;
  const sizeKey = () => 'inset-size:' + channel;
  function saveScale() {
    if (channel) void chrome.storage.local.set({[sizeKey()]:insetScale}).catch(() => {});
  }
  function savePosition() {
    if (channel) void chrome.storage.local.set({[positionKey()]:position}).catch(() => {});
  }
  function element(tag, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    return el;
  }
  function button(label, action) {
    const el = element('button');
    el.type = 'button'; el.textContent = label;
    el.addEventListener('click', action);
    return el;
  }
  function place(el, r) {
    el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
    el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
  }
  function findVideo() {
    const area = (el) => {
      const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (b.width < 160 || b.height < 90 || cs.visibility === 'hidden' || cs.display === 'none' ||
          b.bottom <= 0 || b.top >= innerHeight || b.right <= 0 || b.left >= innerWidth) return 0;
      return b.width*b.height;
    };
    return [...document.querySelectorAll('video')].map(el=>({
      el, size:area(el), primary:!!el.closest?.('.video-player, [data-a-target="video-player"]')
    })).filter(({el,size})=>el.videoWidth && el.videoHeight && size)
      .sort((a,b)=>Number(b.primary)-Number(a.primary) || b.size-a.size ||
        Number(a.el.paused)-Number(b.el.paused))[0]?.el;
  }
  function setSourceBackdrop(black) {
    // Style only Twitch's raw video element; its decoded frames still feed drawImage.
    // Native controls are separate DOM elements and remain visible and interactive.
    if (video && (video.getAttribute('data-tws-black-source')!==null) !== black) {
      video.toggleAttribute('data-tws-black-source',black);
    }
  }
  function stop() {
    setSourceBackdrop(false);
    generation++; cancelAnimationFrame(frame); frame = 0;
    root?.remove(); root = null; video = null; drag = null; insetDrag = null; resizeDrag = null;
    document.removeEventListener('keydown', keyboard, true);
    document.removeEventListener('pointermove', trackPointer, true);
  }
  function keyboard(e) {
    if (e.key === 'Escape' && scene === 'select' && root && !document.fullscreenElement) stop();
  }
  function trackPointer(e) { pointer = {x:e.clientX,y:e.clientY}; lastPointerAt=Date.now(); }
  function syncTools() {
    swapButton.hidden=scene==='swap';
    swapButton.disabled=!valid(crop);
    maskButton.hidden=scene!=='swap';
    maskButton.setAttribute('aria-pressed',String(mask));
    maskButton.textContent=mask?'小窓の顔を表示':'小窓の顔を隠す';
    pickButton.hidden=scene==='select'&&!valid(crop);
    tip.hidden=scene!=='select'||valid(crop);
  }
  function setMode(mode) {
    scene = mode; drag = null; lastPaint = '';
    if (mode !== 'swap') setSourceBackdrop(false);
    surface.toggleAttribute('data-selecting', mode === 'select');
    canvas.hidden = mode !== 'swap';
    insetHandle.hidden = mode !== 'swap'; resizeGrip.hidden = mode !== 'swap';
    insetDrag = null; resizeDrag = null; resizeGrip.removeAttribute('data-dragging');
    insetHandle.removeAttribute('data-dragging');
    box.hidden = true; syncTools();
  }
  async function open(mode) {
    channel = getChannel();
    if (!channel) { error='Twitchのライブチャンネルを開いてください。'; return; }
    video = findVideo();
    if (!video) { error = '映像を再生してからお試しください。'; return; }
    crop = null; position = {x:1,y:1}; insetTravel = null; insetScale = DEFAULT_INSET_SCALE; resizeUnit=null;
    root = element('div'); root.id = 'tws-layer'; root.setAttribute('aria-label','Twitch Wipe Swap');
    canvas = element('canvas'); canvas.setAttribute('aria-hidden','true');
    ctx = canvas.getContext('2d', {alpha:false});
    if (!ctx) { stop(); error = 'このブラウザでは映像を描画できません。'; return; }
    surface = element('div','tws-surface'); box = element('div','tws-selection');
    insetHandle = button('', () => {});
    insetHandle.className = 'tws-inset';
    insetHandle.setAttribute('aria-label','小窓の位置を移動（ドラッグまたは矢印キー。Homeで右下へ）');
    insetHandle.title = 'ドラッグで小窓を移動';
    insetHandle.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || !insetTravel || scene !== 'swap') return;
      e.preventDefault();
      insetHandle.focus({preventScroll:true});
      insetHandle.setPointerCapture(e.pointerId);
      insetHandle.setAttribute('data-dragging','');
      insetDrag={id:e.pointerId,x:e.clientX,y:e.clientY,pos:position,travel:insetTravel};
    });
    function moveInset(e) {
      if (insetDrag?.id !== e.pointerId) return;
      position=movePosition(insetDrag.pos,e.clientX-insetDrag.x,e.clientY-insetDrag.y,insetDrag.travel);
      lastPaint='';
    }
    function finishInset(e) {
      if (insetDrag?.id !== e.pointerId) return;
      insetDrag=null; insetHandle.removeAttribute('data-dragging'); savePosition();
    }
    insetHandle.addEventListener('pointermove',moveInset);
    insetHandle.addEventListener('pointerup',e => { moveInset(e); finishInset(e); });
    insetHandle.addEventListener('pointercancel',finishInset);
    insetHandle.addEventListener('lostpointercapture',finishInset);
    insetHandle.addEventListener('keydown',e => {
      if (!insetTravel || scene !== 'swap') return;
      const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      const dir=dirs[e.key];
      if (!dir && e.key !== 'Home') return;
      e.preventDefault(); e.stopPropagation();
      position=dir ? movePosition(position,dir[0]*(e.shiftKey?32:12),dir[1]*(e.shiftKey?32:12),insetTravel) : {x:1,y:1};
      lastPaint=''; savePosition();
    });
    resizeGrip=button('',()=>{});
    resizeGrip.className='tws-resize';
    resizeGrip.setAttribute('aria-label','小窓の大きさを変更（角をドラッグ、または上下矢印キー）');
    resizeGrip.title='ドラッグで小窓のサイズを変更';
    resizeGrip.addEventListener('pointerdown',e=>{
      if (!e.isPrimary || e.button!==0 || scene!=='swap' || !resizeUnit) return;
      e.preventDefault(); e.stopPropagation();
      resizeGrip.focus({preventScroll:true}); resizeGrip.setPointerCapture(e.pointerId);
      resizeGrip.setAttribute('data-dragging','');
      resizeDrag={id:e.pointerId,x:e.clientX,y:e.clientY,scale:insetScale,unit:resizeUnit,
        sx:position.x>.5?-1:1,sy:position.y>.5?-1:1};
    });
    function moveResize(e) {
      if (resizeDrag?.id!==e.pointerId) return;
      const d=resizeDrag;
      insetScale=resizeScale(d.scale,e.clientX-d.x,e.clientY-d.y,d.sx,d.sy,d.unit);
      lastPaint='';
    }
    function finishResize(e) {
      if (resizeDrag?.id!==e.pointerId) return;
      resizeDrag=null; resizeGrip.removeAttribute('data-dragging'); saveScale();
    }
    resizeGrip.addEventListener('pointermove',moveResize);
    resizeGrip.addEventListener('pointerup',e=>{moveResize(e);finishResize(e);});
    resizeGrip.addEventListener('pointercancel',finishResize);
    resizeGrip.addEventListener('lostpointercapture',finishResize);
    resizeGrip.addEventListener('keydown',e=>{
      if (scene!=='swap' || !['ArrowUp','ArrowDown','Home'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      insetScale=e.key==='Home'?DEFAULT_INSET_SCALE:boundScale(insetScale+(e.key==='ArrowUp'?.03:-.03));
      lastPaint=''; saveScale();
    });
    tools=element('div','tws-tools'); tools.setAttribute('role','group'); tools.setAttribute('aria-label','ワイプ操作');
    tip=element('span','tws-tip'); tip.textContent='ワイプをドラッグで囲む';
    swapButton=button('入れ替え',()=>{if(valid(crop)){setMode('swap');pickButton.focus({preventScroll:true});}});
    pickButton=button('選び直す',()=>{setMode('select'); if (!swapButton.disabled) swapButton.focus({preventScroll:true});});
    maskButton=button('小窓の顔を隠す',()=>{mask=!mask;lastPaint='';syncTools();});
    tools.append(tip,swapButton,pickButton,maskButton,button('元に戻す',stop));
    root.append(canvas,surface,box,insetHandle,resizeGrip,tools); document.documentElement.append(root);
    surface.addEventListener('pointerdown', e => {
      if (scene !== 'select' || e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      drag = {id:e.pointerId, start:{x:e.clientX,y:e.clientY}, end:{x:e.clientX,y:e.clientY}};
      surface.setPointerCapture(e.pointerId);
    });
    surface.addEventListener('pointermove', e => {
      if (drag?.id === e.pointerId) drag.end = {x:e.clientX,y:e.clientY};
    });
    surface.addEventListener('pointerup', e => {
      if (drag?.id !== e.pointerId || !video) return;
      const area = videoRect(), image = fitted(area);
      const chosen = selection(drag.start, {x:e.clientX,y:e.clientY}, image, intersect(image,area));
      drag = null;
      if (!valid(chosen)) return;
      crop = chosen;
      if (channel) void chrome.storage.local.set({[key()]:crop}).catch(() => {});
      syncTools(); swapButton.focus({preventScroll:true});
    });
    surface.addEventListener('pointercancel', () => { drag = null; });
    surface.addEventListener('lostpointercapture', () => { drag = null; });
    document.addEventListener('keydown',keyboard,true);
    document.addEventListener('pointermove',trackPointer,{capture:true,passive:true});
    setMode(mode);
    const ticket = ++generation, storageKey = key(), savedPositionKey = positionKey(), savedSizeKey = sizeKey(), initialPosition = position;
    frame = requestAnimationFrame(tick);
    if (channel) {
      const data = await chrome.storage.local.get([storageKey,savedPositionKey,savedSizeKey]).catch(() => ({}));
      if (ticket !== generation) return;
      if (!insetDrag && position === initialPosition && validPosition(data[savedPositionKey])) {
        position = data[savedPositionKey]; lastPaint = '';
      }
      if (!resizeDrag && insetScale===DEFAULT_INSET_SCALE && validScale(data[savedSizeKey])) {
        insetScale = data[savedSizeKey]; lastPaint='';
      }
      if (!crop && valid(data[storageKey])) {crop = data[storageKey];syncTools();}
    }
    if (mode === 'swap' && !valid(crop)) setMode('select');
  }
  function safetyHeight(h) { return Math.min(68,h*.25); }
  function visiblePopover(player) {
    if (!player) return false;
    const panels=player.querySelectorAll('[data-a-target="player-settings-menu"], [data-a-target="player-settings-menu-wrapper"], [role="menu"], [role="dialog"]');
    return [...panels].some(el => {
      if (el.closest('[hidden],[aria-hidden="true"]') || !el.getClientRects().length) return false;
      const style=getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
    });
  }
  function videoRect() {
    const b = video.getBoundingClientRect(); return rect(b.left,b.top,b.width,b.height);
  }
  function fitted(area) { return fit(video.videoWidth,video.videoHeight,area,getComputedStyle(video).objectFit); }
  function tick() {
    try { render(); }
    catch {
      stop();
      error='映像を表示できないため元に戻しました。';
    }
  }
  function render() {
    if (!root?.isConnected && root && !root.parentElement) { stop(); return; }
    if (!root) return;
    if (channel !== getChannel()) { stop(); return; }
    const currentArea=videoRect();
    if (!video.isConnected || !currentArea.w || !currentArea.h) {
      setSourceBackdrop(false);
      const replacement = findVideo();
      if (!replacement) { root.hidden=true; frame=requestAnimationFrame(tick); return; }
      video=replacement; lastPaint='';
    }
    const area = videoRect(), image = fitted(area), fullscreen = document.fullscreenElement;
    const parent = fullscreen && fullscreen.contains(video) && fullscreen !== video ? fullscreen : document.documentElement;
    if (root.parentElement !== parent) parent.append(root);
    root.hidden = !area.w || !area.h || fullscreen === video || !video.videoWidth || !video.videoHeight;
    if (root.hidden) setSourceBackdrop(false);
    if (!root.hidden) {
      place(root,area);
      const safe = safetyHeight(area.h);
      const overPlayer = pointer && pointer.x>=area.x && pointer.x<=area.x+area.w &&
        pointer.y>=area.y && pointer.y<=area.y+area.h+4;
      const nearControls = overPlayer && pointer.y>=area.y+area.h-safe-24;
      const player = video.closest?.('.video-player, [data-a-target="video-player"]');
      const nativeMenu = visiblePopover(player);
      const playerFocused = document.activeElement?.closest?.('.player-controls, [data-a-target="player-controls"], [data-a-target="player-theatre-mode-button"], [data-a-target="player-fullscreen-button"], [data-a-target="player-volume-slider"], [data-a-target="player-mute-unmute-button"]');
      const showNativeBar=nearControls || playerFocused || (overPlayer && Date.now()-lastPointerAt<2750);
      // No input-catching layer over Twitch's toolbar; show native controls when active.
      // While Twitch opens a native popover, defer the whole surface until it closes.
      surface.style.bottom = safe+'px';
      surface.hidden = nativeMenu; tools.hidden = nativeMenu;
      canvas.style.clipPath = showNativeBar ? 'inset(0 0 '+safe+'px 0)' : '';
      canvas.hidden = scene !== 'swap' || nativeMenu;
      if (canvas.hidden || video.readyState < 2) setSourceBackdrop(false);
      insetHandle.hidden = resizeGrip.hidden = scene !== 'swap' || nativeMenu;
      const shown = scene === 'select' && (drag
        ? selection(drag.start,drag.end,image,intersect(area,image)) : crop);
      box.hidden = !shown;
      if (shown) place(box,toPixels(shown,rect(image.x-area.x,image.y-area.y,image.w,image.h)));
      if (scene === 'swap' && valid(crop) && video.readyState >= 2) {
        const layout=inset(video.videoWidth,video.videoHeight,area.w,area.h-safe,position,insetScale);
        insetTravel=layout.travel; resizeUnit=layout.unit; place(insetHandle,layout.area);
        const grip=Math.min(28,layout.area.w,layout.area.h);
        const sx=position.x>.5, sy=position.y>.5;
        const a=layout.area;
        resizeGrip.style.cursor=sx===sy?'nwse-resize':'nesw-resize';
        place(resizeGrip,rect(a.x+(sx?0:a.w-grip),a.y+(sy?0:a.h-grip),grip,grip));
        const dimensions = video.videoWidth + 'x' + video.videoHeight;
        const dpr = Math.min(devicePixelRatio || 1,2,1920/area.w,1080/area.h);
        const w = Math.max(1,Math.round(area.w*dpr)), h = Math.max(1,Math.round(area.h*dpr));
        const stamp = video.currentTime + ':' + w + ':' + h + ':' + dimensions;
        if (stamp !== lastPaint) {
          try { draw(w,h,area.h); lastPaint = stamp; }
          catch { stop(); error = '映像を描画できないため元に戻しました。'; return; }
        }
        if (!nativeMenu && lastPaint) setSourceBackdrop(true);
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function draw(w,h,cssH) {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.fillStyle = '#101014'; ctx.fillRect(0,0,w,h);
    const sw = video.videoWidth, sh = video.videoHeight;
    const s = toPixels(crop,rect(0,0,sw,sh)), main = centeredWipe(s.w,s.h,w,h,h*safetyHeight(cssH)/cssH);
    ctx.drawImage(video,s.x,s.y,s.w,s.h,main.x,main.y,main.w,main.h);
    const small = inset(sw,sh,w,h*(1-safetyHeight(cssH)/cssH),position,insetScale).area;
    ctx.fillStyle = '#fff'; ctx.fillRect(small.x-1,small.y-1,small.w+2,small.h+2);
    ctx.drawImage(video,small.x,small.y,small.w,small.h);
    if (mask) {
      const p = toPixels(crop,small); ctx.fillStyle = '#24212a'; ctx.fillRect(p.x,p.y,p.w,p.h);
    }
  }
  async function run(command) {
    if (root && channel !== getChannel()) stop();
    if (command !== 'status') error='';
    if (command === 'restore') stop();
    if (command === 'toggle') { if (root) stop(); else await open('select'); }
    if (command === 'select' || command === 'swap') {
      if (!root) await open(command);
      else if (command === 'select') setMode('select');
      else if (valid(crop)) setMode('swap');
    }
    if (command === 'mask' && root && scene === 'swap') { mask=!mask; lastPaint=''; syncTools(); }
    if (command === 'reset-position' && root && scene === 'swap') {
      position={x:1,y:1}; lastPaint=''; savePosition();
    }
    let hasCrop=!!root && valid(crop);
    if (!root && getChannel()) {
      const currentKey='crop:'+getChannel(), data=await chrome.storage.local.get([currentKey]).catch(()=>({}));
      hasCrop=valid(data[currentKey]);
    }
    return {mode:root ? scene : 'off',hasCrop,mask,error};
  }
  globalThis.__twitchWipeController = {run};
  chrome.runtime.onMessage.addListener((message,sender,respond) => {
    if (message?.type !== 'tws-command' || sender.id !== chrome.runtime.id || !['status','toggle'].includes(message.command)) return;
    run(message.command).then(respond).catch(() => respond({error:'状態を取得できませんでした。'}));
    return true;
  });
})();
