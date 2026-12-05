(() => {
  'use strict';
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  function rect(x, y, w, h) { return {x, y, w, h}; }
  function contain(sw, sh, area) {
    const scale = Math.min(area.w / sw, area.h / sh);
    const w = sw * scale, h = sh * scale;
    return rect(area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h);
  }
  function fit(sw, sh, area, mode) {
    if (mode === 'fill') return area;
    if (mode !== 'cover') return contain(sw, sh, area);
    const s = Math.max(area.w / sw, area.h / sh);
    return rect(area.x + (area.w - sw * s) / 2, area.y + (area.h - sh * s) / 2, sw * s, sh * s);
  }
  function selection(a, b, image, visible) {
    const x1 = clamp(Math.min(a.x, b.x), visible.x, visible.x + visible.w);
    const y1 = clamp(Math.min(a.y, b.y), visible.y, visible.y + visible.h);
    const x2 = clamp(Math.max(a.x, b.x), visible.x, visible.x + visible.w);
    const y2 = clamp(Math.max(a.y, b.y), visible.y, visible.y + visible.h);
    if (x2 - x1 < 12 || y2 - y1 < 12) return null;
    return rect((x1-image.x)/image.w, (y1-image.y)/image.h, (x2-x1)/image.w, (y2-y1)/image.h);
  }
  function valid(r) {
    return !!r && [r.x,r.y,r.w,r.h].every(Number.isFinite) && r.x >= 0 && r.y >= 0 &&
      r.w > 0 && r.h > 0 && r.x+r.w <= 1.000001 && r.y+r.h <= 1.000001;
  }
  function toPixels(r, area) { return rect(area.x+r.x*area.w, area.y+r.y*area.h, r.w*area.w, r.h*area.h); }
  function intersect(a, b) {
    const x=Math.max(a.x,b.x), y=Math.max(a.y,b.y);
    return rect(x,y,Math.max(0,Math.min(a.x+a.w,b.x+b.w)-x),Math.max(0,Math.min(a.y+a.h,b.y+b.h)-y));
  }
  function validPosition(p) {
    return !!p && [p.x,p.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1);
  }
  function movePosition(p, dx, dy, travel) {
    return {x:clamp(p.x + dx/Math.max(1,travel.w),0,1), y:clamp(p.y + dy/Math.max(1,travel.h),0,1)};
  }
  function centeredWipe(sw, sh, w, h, toolbarSpace) {
    const margin = clamp(toolbarSpace,0,h/3);
    return contain(sw,sh,rect(0,margin,w,h-margin*2));
  }
  const DEFAULT_INSET_SCALE = .32;
  const validScale = value => Number.isFinite(value) && value >= .16 && value <= .64;
  const boundScale = value => clamp(value,.16,.64);
  function resizeScale(scale,dx,dy,signX,signY,unit) {
    const norm = unit.w*unit.w+unit.h*unit.h;
    return boundScale(norm > 0 ? scale + (dx*signX*unit.w+dy*signY*unit.h)/norm : scale);
  }
  function inset(sw, sh, w, h, pos, scale=DEFAULT_INSET_SCALE) {
    const gap = Math.min(w/10,h/10,Math.max(8,w*.015));
    const unit = contain(sw,sh,rect(0,0,w,h*.9375));
    const small = rect(0,0,unit.w*scale,unit.h*scale);
    const travel = {w:Math.max(0,w-small.w-gap*2),h:Math.max(0,h-small.h-gap*2)};
    return {area:rect(gap+pos.x*travel.w,gap+pos.y*travel.h,small.w,small.h),travel,unit};
  }
  const api = {rect, contain, fit, selection, valid, toPixels, intersect,validPosition,movePosition,inset,centeredWipe,DEFAULT_INSET_SCALE,validScale,boundScale,resizeScale};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.__twitchWipeGeometry = api;
})();
