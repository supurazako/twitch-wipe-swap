const test = require('node:test');
const assert = require('node:assert/strict');
const g = require('./geometry.js');
test('letterboxed video maps pointer positions to normalized source pixels', () => {
  const area = g.rect(100,100,800,600);
  const image = g.contain(1600,900,area);
  assert.deepEqual(image,g.rect(100,175,800,450));
  const chosen = g.selection({x:700,y:400},{x:900,y:625},image,g.intersect(area,image));
  assert.deepEqual(chosen,g.rect(.75,.5,.25,.5));
  assert.deepEqual(g.toPixels(chosen,g.rect(0,0,1920,1080)),g.rect(1440,540,480,540));
});
test('reverse drag clips to actual image and rejects letterbox-only or accidental drags', () => {
  const area = g.rect(0,0,800,600);
  const image = g.fit(1600,900,area,'contain');
  assert.deepEqual(g.selection({x:200,y:300},{x:-20,y:40},image,image),g.rect(0,0,.25,.5));
  assert.equal(g.selection({x:20,y:30},{x:200,y:60},image,image),null);
  assert.equal(g.selection({x:200,y:200},{x:205,y:208},image,image),null);
});
test('cover uses the displayed portion rather than assuming whole source is visible', () => {
  const area = g.rect(0,0,400,400), image = g.fit(800,400,area,'cover');
  assert.deepEqual(g.selection({x:0,y:0},{x:400,y:400},image,g.intersect(area,image)),g.rect(.25,0,.5,1));
});
test('loaded data is validated', () => {
  for (const bad of [null,{},g.rect(0,0,NaN,1),g.rect(.5,0,.7,1),g.rect(-.1,0,.5,.5)]) assert.equal(g.valid(bad),false);
  assert.equal(g.valid(g.rect(.75,.5,.25,.5)),true);
});
test('inset drag clamps both edges and survives viewport resizing', () => {
  const before=g.inset(1920,1080,800,450,{x:1,y:1});
  const pos=g.movePosition({x:1,y:1},-20000,-20000,before.travel);
  assert.deepEqual(pos,{x:0,y:0});
  const after=g.inset(1920,1080,400,300,pos);
  assert.equal(after.area.x,after.area.y);
  assert.ok(after.area.x>=0 && after.area.x+after.area.w<=400);
  assert.ok(after.area.y>=0 && after.area.y+after.area.h<=300);
  assert.deepEqual(g.movePosition(pos,3000,3000,after.travel),{x:1,y:1});
  assert.equal(g.validPosition({x:2,y:1}),false);
});
test('non-16:9 crops are centered horizontally and vertically and preserve aspect ratio',()=>{
  for(const [sw,sh] of [[240,640],[400,400],[800,180],[1600,900]]) {
    const target=g.centeredWipe(sw,sh,1000,562,68);
    assert.ok(Math.abs(target.x+target.w/2-500)<1e-8);
    assert.ok(Math.abs(target.y+target.h/2-281)<1e-8);
    assert.ok(Math.abs(target.w/target.h-sw/sh)<1e-8);
    assert.ok(target.x>=0&&target.y>=68&&target.y+target.h<=494+1e-8);
  }
});
test('dragging the inward corner grows the inset without changing its aspect or crossing bounds',()=>{
  const pos={x:1,y:1}; const before=g.inset(1600,900,800,450,pos);
  const scale=g.resizeScale(.32,-220,-125,-1,-1,before.unit);
  assert.ok(scale>.32);
  const after=g.inset(1600,900,800,450,pos,scale);
  assert.equal(after.area.x+after.area.w,before.area.x+before.area.w);
  assert.equal(after.area.y+after.area.h,before.area.y+before.area.h);
  assert.ok(Math.abs(after.area.w/after.area.h-1600/900)<1e-8);
  assert.equal(g.resizeScale(.32,100000,100000,-1,-1,before.unit),.16);
});
