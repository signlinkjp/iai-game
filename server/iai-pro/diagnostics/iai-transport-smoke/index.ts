// Admin-only, finite, no user data. Invoke from Supabase Dashboard.
const PROJECT = 'https://siivncidktbuyqwsjeqd.supabase.co';
const PUBLIC_KEY = "sb_publishable_lrs0ilfAGmibFiiP4DHYaA_Bk7lgzuZ";
const reply = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
let busy=false;
Deno.serve(async req=>{
 const admin=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!admin||req.headers.get('authorization')!=='Bearer '+admin)return reply({error:'ADMIN_REQUIRED'},403);
 if(req.method!=='POST')return reply({error:'POST_REQUIRED'},405);
 if(busy)return reply({error:'BUSY'},429);
 busy=true;
 const sockets=[];const start=Date.now();let stage='HTTPS';
 try{
  const health=await fetch(PROJECT+'/auth/v1/health',{headers:{apikey:PUBLIC_KEY},signal:AbortSignal.timeout(5000)});
  const httpStatus=health.status;await health.body?.cancel();
  if(!health.ok)return reply({ok:false,stage,httpStatus},502);
  stage='JOIN';
  const topic='realtime:iai-smoke-v3:'+crypto.randomUUID();
  const url=new URL(PROJECT.replace('https:','wss:')+'/realtime/v1/websocket');
  url.searchParams.set('apikey',PUBLIC_KEY);url.searchParams.set('vsn','1.0.0');
  function connect(){
   return new Promise((resolve,reject)=>{
    const ws=new WebSocket(url);sockets.push(ws);const listeners=new Map();
    let ready=false;
    const timer=setTimeout(()=>reject(Error('JOIN_TIMEOUT')),6000);
    ws.onopen=()=>ws.send(JSON.stringify({topic,event:'phx_join',ref:'1',join_ref:'1',payload:{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false},access_token:PUBLIC_KEY}}));
    ws.onerror=()=>{clearTimeout(timer);if(!ready)reject(Error('SOCKET_ERROR'));};
    ws.onclose=()=>{clearTimeout(timer);if(!ready)reject(Error('SOCKET_CLOSED'));};
    ws.onmessage=ev=>{
     let m;try{m=JSON.parse(ev.data)}catch{return;}
     if(m.topic!==topic)return;
     if(m.event==='phx_reply'&&m.ref==='1'&&!ready){
      clearTimeout(timer);if(m.payload?.status!=='ok'){reject(Error('JOIN_DENIED'));return;}ready=true;
      resolve({send:(event,token)=>ws.send(JSON.stringify({topic,event:'broadcast',join_ref:'1',ref:'2',payload:{type:'broadcast',event,payload:{token}}})),
       receive:event=>new Promise((ok,fail)=>{const t=setTimeout(()=>{listeners.delete(event);fail(Error('MESSAGE_TIMEOUT'));},4000);listeners.set(event,v=>{clearTimeout(t);listeners.delete(event);ok(v);});})});
     }
     if(m.event==='broadcast')listeners.get(m.payload?.event)?.(m.payload?.payload?.token);
    };
   });
  }
  const [a,b]=await Promise.all([connect(),connect()]);stage='A_TO_B';const token=crypto.randomUUID();
  const rb=b.receive('smoke-a');a.send('smoke-a',token);if(await rb!==token)throw Error('MISMATCH');
  stage='B_TO_A';const ra=a.receive('smoke-b');b.send('smoke-b',token);if(await ra!==token)throw Error('MISMATCH');
  return reply({ok:true,httpsStatus:httpStatus,sockets:2,bidirectional:true,elapsedMs:Date.now()-start,scope:'public transport only'});
 }catch(_){return reply({ok:false,stage,elapsedMs:Date.now()-start},502);}
 finally{for(const ws of sockets)try{ws.close()}catch{}busy=false;}
});
