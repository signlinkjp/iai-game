// Server only. The dependency authorize must verify real Apple purchase and Auth.
// Never use a client user_id, purchase ID, environment or expiry.
export function createAdmissionHandler({authorize,serviceRpc,environment,randomCode}) {
 if(!['Sandbox','Production'].includes(environment)||[authorize,serviceRpc,randomCode].some(x=>typeof x!=='function'))throw Error('Missing trusted configuration');
 const respond=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 const codeOK=x=>typeof x==='string'&&/^[A-HJ-NP-Z2-9]{8}$/.test(x);
 const uuidOK=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 return async req=>{
  if(req.method!=='POST')return respond({allowed:false,reason:'METHOD'},405);
  try{
   const bearer=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
   if(!bearer||bearer.length>8192)return respond({allowed:false,reason:'AUTH_REQUIRED'},401);
   const raw=await req.text();
   if(raw.length>40000)return respond({allowed:false,reason:'SIZE'},413);
   let b;try{b=JSON.parse(raw)}catch{return respond({allowed:false,reason:'INVALID'},400);}
   if(!b||typeof b!=='object'||Array.isArray(b))return respond({allowed:false,reason:'INVALID'},400);
   const op=b.operation??'room';
   let code=null;
   if(op==='room'){
    if(b.mode!=='room'||typeof b.create!=='boolean'||!Number.isInteger(b.capacity)||b.capacity<2||b.capacity>4)return respond({allowed:false,reason:'INVALID'},400);
    code=b.create?randomCode():b.code;if(!codeOK(code))return respond({allowed:false,reason:'INVALID'},400);
   }else if(op==='quick'){
    if(typeof b.cancel!=='boolean')return respond({allowed:false,reason:'INVALID'},400);
    code=b.cancel?null:randomCode();if(!b.cancel&&!codeOK(code))return respond({allowed:false,reason:'INVALID'},400);
   }else if(op==='state'){
    if(!uuidOK(b.roomId)||!['status','start','close'].includes(b.action))return respond({allowed:false,reason:'INVALID'},400);
   }else return respond({allowed:false,reason:'INVALID'},400);
   const g=await authorize({bearer,signedTransaction:b.signedTransaction});
   if(!g?.allowed||g.environment!==environment||!uuidOK(g.accountId))return respond({allowed:false,reason:'PRO_REQUIRED'},403);
   const recorded=await serviceRpc('iai_record_grant_v1',{p_user:g.accountId,p_original:g.originalTransactionId,p_env:environment,p_expires:new Date(g.expiresAt).toISOString()});
   if(recorded!==true)return respond({allowed:false,reason:'GRANT_REJECTED'},403);
   const common={p_user:g.accountId,p_env:environment};let result;
   if(op==='room')result=await serviceRpc('iai_admit_v1',{...common,p_mode:'room',p_capacity:b.capacity,p_code:code,p_create:b.create});
   else if(op==='quick')result=await serviceRpc('iai_quick_v1',{...common,p_code:code,p_cancel:b.cancel});
   else result=await serviceRpc('iai_room_state_v1',{...common,p_room:b.roomId,p_action:b.action});
   if(result?.allowed!==true)return respond({allowed:false,reason:'ADMISSION_REJECTED'},409);
   // Whitelist responses. Quick match never exposes a join code.
   const out={allowed:true};
   if(uuidOK(result.room_id))out.roomId=result.room_id;
   if(Number.isInteger(result.capacity))out.capacity=result.capacity;
   if(Number.isInteger(result.count))out.count=result.count;
   if(['waiting','matched','playing','closed','cancelled'].includes(result.status))out.status=result.status;
   if(typeof result.host==='boolean')out.host=result.host;
   if(op==='room')out.code=code;
   return respond(out,200);
  }catch(_){return respond({allowed:false,reason:'UNAVAILABLE'},503);}
 };
}
