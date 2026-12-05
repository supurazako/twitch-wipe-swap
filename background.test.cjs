const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
function fixture(existing=false) {
  let click;
  const calls=[];
  const chrome={
    action:{onClicked:{addListener(fn){click=fn;}},
      async setBadgeText({text}){calls.push('badge:'+text);}, async setTitle(){}},
    tabs:{async sendMessage(id,{command}) {
      calls.push(command);
      if(command==='status'&&!existing) throw new Error('no listener');
      return {mode:'off'};
    }},
    scripting:{async insertCSS(){calls.push('css');},async executeScript(){calls.push('inject');}}
  };
  vm.runInNewContext(readFileSync('background.js','utf8'),{chrome,URL});
  return {click,calls};
}
test('only the explicitly clicked HTTPS Twitch tab is injected',async()=>{
  for(const url of ['http://www.twitch.tv/example','https://www.twitch.tv.example.net/','https://example.net/','garbage']){
    const p=fixture(); await p.click({id:42,url});
    assert.deepEqual(p.calls,['badge:TW']);
  }
  const p=fixture();
  await p.click({id:42,url:'https://www.twitch.tv/example'});
  assert.deepEqual(p.calls,['status','css','inject','toggle','badge:']);
});
test('an active worker reuses the existing content script and coalesces rapid toolbar clicks',async()=>{
  const p=fixture(true), tab={id:42,url:'https://www.twitch.tv/example'};
  await Promise.all([p.click(tab),p.click(tab)]);
  assert.deepEqual(p.calls,['status','toggle','badge:']);
  await p.click(tab);
  assert.deepEqual(p.calls,['status','toggle','badge:','status','toggle','badge:']);
});
