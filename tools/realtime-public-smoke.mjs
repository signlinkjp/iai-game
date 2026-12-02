// Manual opt-in real-network smoke test. Node >=22; no dependencies.
// Two disposable sockets, isolated random topic, no app user or purchase data.
// Only exercises the free public transport. Not a Pro authorization or iPhone test.
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const endpoint=process.env.IAI_REALTIME_URL;
const key=process.env.IAI_REALTIME_PUBLISHABLE_KEY;
if(!endpoint||!key)throw Error('Set IAI_REALTIME_URL and IAI_REALTIME_PUBLISHABLE_KEY locally; do not commit them.');
const base=new URL(endpoint);
if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password)throw Error('Invalid endpoint');
if(!key.startsWith('sb_publishable_'))throw Error('Use a publishable key, never a secret/service-role key.');
const topic='realtime:iai-duel-v2:smoke-'+randomBytes(12).toString('hex');
const url=new URL('/realtime/v1/websocket',base);url.protocol='wss:';
url.searchParams.set('apikey',key);url.searchParams.set('vsn','1.0.0');
const sockets=[];
function connect(id){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(url);sockets.push(ws);
  let joined=false,seq=0;
  const listeners=new Map();
  const timeout=setTimeout(()=>reject(Error('Join timeout')),8000);
  const send=(event,payload,ref=null)=>ws.send(JSON.stringify({topic,event,payload,ref,join_ref:'1'}));
  ws.addEventListener('open',()=>send('phx_join',{access_token:key,config:{broadcast:{ack:false,self:false},presence:{key:id,enabled:true},postgres_changes:[]}},'1'));
  ws.addEventListener('error',()=>{clearTimeout(timeout);reject(Error('WebSocket failed'));});
  ws.addEventListener('close',()=>{clearTimeout(timeout);if(!joined)reject(Error('Disconnected before join'));});
  ws.addEventListener('message',ev=>{
   let m;try{m=JSON.parse(ev.data)}catch{return;}
   if(m.topic!==topic)return;
   if(m.event==='phx_reply'&&m.ref==='1'&&!joined){
    clearTimeout(timeout);
    if(m.payload?.status!=='ok'){reject(Error('Channel join denied'));return;}
    joined=true;resolve({broadcast(event,payload){send('broadcast',{type:'broadcast',event,payload});},receive(event){
     return new Promise((ok,fail)=>{const t=setTimeout(()=>{listeners.delete(event);fail(Error('Broadcast timeout'));},5000);
      listeners.set(event,p=>{clearTimeout(t);listeners.delete(event);ok(p);});});
    }});
   }
   if(m.event==='broadcast')listeners.get(m.payload?.event)?.(m.payload.payload);
  });
 });
}
try{
 const [a,b]=await Promise.all([connect('smoke-a'),connect('smoke-b')]);
 const token=randomBytes(16).toString('hex');
 const received=b.receive('smoke-ping');a.broadcast('smoke-ping',{token});
 assert.equal((await received).token,token);
 const reply=a.receive('smoke-pong');b.broadcast('smoke-pong',{token});
 assert.equal((await reply).token,token);
 console.log('PASS: two real sockets joined and exchanged both broadcasts; free transport only.');
}catch(_){console.error('FAIL: real Realtime connection or broadcast did not complete. Check endpoint, network and server permissions.');process.exitCode=1;}
finally{for(const ws of sockets)try{ws.close()}catch{}}
