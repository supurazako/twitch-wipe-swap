'use strict';
const busyTabs = new Set();
chrome.action.onClicked.addListener(async tab => {
  const tabId=tab.id;
  if (!Number.isInteger(tabId) || busyTabs.has(tabId)) return;
  busyTabs.add(tabId);
  try {
    let url;
    try { url = new URL(tab.url || 'about:blank'); } catch {}
    if (url?.protocol!=='https:' || !['www.twitch.tv','twitch.tv'].includes(url.hostname)) {
      await badge(tabId,'TW','Twitchの視聴ページで開いてください');
      return;
    }
    const send = command => chrome.tabs.sendMessage(tabId,{type:'tws-command',command});
    if (!(await send('status').catch(()=>null))) {
      const target={tabId};
      await chrome.scripting.insertCSS({target,files:['overlay.css']});
      await chrome.scripting.executeScript({target,files:['geometry.js','content.js']});
    }
    const state=await send('toggle');
    if (!state) throw new Error('content script did not respond');
    await badge(tabId,state.error?'!':'',state.error||'ワイプを選択・入れ替え');
  } catch {
    await badge(tabId,'!','Twitchを再読み込みしてお試しください').catch(()=>{});
  } finally {
    busyTabs.delete(tabId);
  }
});
async function badge(tabId,text,title) {
  await chrome.action.setBadgeText({tabId,text});
  await chrome.action.setTitle({tabId,title});
}
