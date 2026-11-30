import {app,BrowserWindow,Menu,dialog,shell,session,Notification} from 'electron';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {serverOrigin,trustedUrl,externalUrl} from './policy.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const config=JSON.parse(readFileSync(path.join(dir,'server.json'),'utf8'));
const origin=serverOrigin(app.isPackaged?config.origin:process.env.VIEWLY_DESKTOP_ORIGIN||config.origin);
const prefs={nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false,devTools:!app.isPackaged,partition:'persist:viewly'};
let mainWindow,clientSession,timer,notifications=false,baseline=null,checking=false;
const windows=new Set();
const russian=()=>app.getLocale().startsWith('ru');
const tr=(ru,en)=>russian()?ru:en;
const updatePage='https://github.com/alinakashafutdinova/Viewly/actions';
app.enableSandbox();
function safeBrowser(url){
 const safe=externalUrl(url);if(!safe)return;
 const win=BrowserWindow.getFocusedWindow()||mainWindow;
 if(!win||win.isDestroyed())return;
 void dialog.showMessageBox(win,{type:'question',buttons:[tr('Отмена','Cancel'),tr('Открыть в браузере','Open in browser')],defaultId:0,cancelId:0,message:tr('Открыть внешний сайт?','Open external website?'),detail:safe}).then(r=>{if(r.response===1)return shell.openExternal(safe);}).catch(()=>{});
}
function secureContents(contents){
 contents.on('will-attach-webview',event=>event.preventDefault());
 contents.on('will-navigate',event=>{if(!trustedUrl(event.url,origin)){event.preventDefault();safeBrowser(event.url);}});
 contents.on('will-redirect',event=>{if(!trustedUrl(event.url,origin))event.preventDefault();});
 contents.on('will-frame-navigate',event=>{if(!trustedUrl(event.url,origin)){event.preventDefault();if(event.isMainFrame)safeBrowser(event.url);}});
 contents.setWindowOpenHandler(({url})=>{
   if(trustedUrl(url,origin))return {action:'allow',overrideBrowserWindowOptions:{width:1100,height:800,webPreferences:prefs}};
   safeBrowser(url);return {action:'deny'};
 });
}
app.on('web-contents-created',(_e,c)=>secureContents(c));
function createWindow(){
 const w=new BrowserWindow({width:1360,height:880,minWidth:380,minHeight:540,backgroundColor:'#F6F5F8',title:'Viewly',show:false,webPreferences:prefs,icon:app.isPackaged?path.join(process.resourcesPath,'icon.png'):path.join(dir,'build','icon.png')});
 windows.add(w);w.on('closed',()=>{windows.delete(w);if(mainWindow===w)mainWindow=null;});
 w.once('ready-to-show',()=>w.show());w.webContents.on('did-fail-load',(_e,code,_description,_url,isMainFrame)=>{
   if(!isMainFrame||code===-3||w.isDestroyed())return;w.show();
   void dialog.showMessageBox(w,{type:'warning',message:tr('Не удалось подключиться к Viewly','Could not connect to Viewly'),detail:origin,buttons:[tr('Повторить','Retry'),tr('Закрыть','Close')],defaultId:0,cancelId:1}).then(r=>{if(w.isDestroyed())return;if(r.response===0)void w.loadURL(origin).catch(()=>{});else w.close();}).catch(()=>{});
 });
 void w.loadURL(origin).catch(()=>{});return w;
}
async function checkNotifications(){
 if(!notifications||checking||!clientSession||!mainWindow||mainWindow.isDestroyed())return;
 checking=true;
 try{
  // Use the existing browser session, never export credentials or accept a remote IPC command.
  const [a,b]=await Promise.all(['/api/notifications','/api/market/notices'].map(p=>clientSession.fetch(origin+p,{redirect:'error',cache:'no-store',credentials:'include',signal:AbortSignal.timeout(8000)})));
  if(!a.ok||!b.ok){baseline=null;return;}
  const smart=await a.json(),market=await b.json();
  if(!Array.isArray(smart.items)||!Array.isArray(market))return;
  const ids=new Set([...smart.items.filter(x=>!x.seen),...market.filter(x=>!Number(x.seen))].map(x=>String(x.id)));
  const fresh=baseline&&[...ids].some(id=>!baseline.has(id));baseline=ids;
  if(fresh&&notifications&&!BrowserWindow.getFocusedWindow()&&Notification.isSupported()){
   const n=new Notification({title:'Viewly',body:tr('У вас новые события. Откройте Viewly, чтобы посмотреть.','You have new activity. Open Viewly to see details.')});
   n.on('click',()=>{if(mainWindow&&!mainWindow.isDestroyed()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.show();mainWindow.focus();}});n.show();
  }
 }catch{baseline=null;}finally{checking=false;}
}
function setupMenu(){
 const template=[
 {label:'Viewly',submenu:[{label:tr('О сервисе','About'),click:()=>dialog.showMessageBox({message:'Viewly '+app.getVersion(),detail:origin})},{label:tr('Проверить сборки','Check builds'),click:()=>safeBrowser(updatePage)},{type:'separator'},{role:'quit'}]},
 {label:tr('Правка','Edit'),submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
 {label:tr('Вид','View'),submenu:[{label:tr('Главная','Home'),click:()=>{const w=BrowserWindow.getFocusedWindow()||mainWindow;if(w)void w.loadURL(origin).catch(()=>{});}},{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
 {label:tr('Уведомления','Notifications'),submenu:[{label:tr('Уведомления в фоне (до выхода)','Background notifications (until quit)'),type:'checkbox',checked:false,click:item=>{notifications=item.checked;baseline=null;if(notifications)void checkNotifications();}}]},
 {role:'windowMenu'}];
 Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
 app.on('second-instance',()=>{if(mainWindow&&!mainWindow.isDestroyed()){mainWindow.restore();mainWindow.show();mainWindow.focus();}});
 app.whenReady().then(()=>{
  if(process.platform==='win32')app.setAppUserModelId('app.viewly.desktop');
  clientSession=session.fromPartition(prefs.partition);
  clientSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  clientSession.setPermissionCheckHandler(()=>false);
  // Only trusted-origin network requests, plus internal resources used by previews.
  clientSession.webRequest.onBeforeRequest((details,cb)=>{const u=details.url;cb({cancel:!trustedUrl(u,origin)&&!u.startsWith('blob:')&&!u.startsWith('data:')&&!u.startsWith('devtools:')});});
  setupMenu();mainWindow=createWindow();timer=setInterval(checkNotifications,60000);
  app.on('activate',()=>{if(!mainWindow)mainWindow=createWindow();});
 });
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
 app.on('before-quit',()=>{clearInterval(timer);notifications=false;});
}
