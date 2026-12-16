// Optional hand-off from the campus chat dialog. Only in top-level HTTP(S)
// tabs, once, with an ephemeral origin-scoped channel. No server hand-off.
export function receiveFromChat(open,available,notice){
 if(!/^https?:$/.test(location.protocol)||window.top!==window)return;
 const m=location.hash.match(/^#inbox=([a-f0-9]{32})$/);
 if(!m)return;
 let channel;
 try{
    history.replaceState(null,'',location.pathname+location.search);
    channel=new BroadcastChannel('campus.whole.'+m[1]);
 }catch{notice('请在本页重新选择 PDF。');return}
 let closed=false;
 function close(){
    if(closed)return;
    closed=true;clearTimeout(timer);channel.close();window.removeEventListener('pagehide',close)
 }
 const timer=setTimeout(()=>{close();if(available())notice('没有收到课件，请在本页选择。')},40000);
 window.addEventListener('pagehide',close);
 channel.onmessage=ev=>{
    if(closed||ev.origin!==location.origin||ev.data?.kind!=='course-pdf')return;
    const f=ev.data.file;
    if(!(f instanceof File)||!available()||f.size>100*1024*1024||!f.size||(!/\.pdf$/i.test(f.name)&&f.type!=='application/pdf')){close();return}
    channel.postMessage('received');close();open(f);
 };
 channel.postMessage('ready');
}
