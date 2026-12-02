// Server-only HTTP handler factory. No real credentials or test bypass.
 // Deploy only after Apple SDK, API keys and verified Supabase Auth are configured.
export function createAdmissionHandler({authorize,serviceRpc,environment,randomCode}) {
 if(!['Sandbox','Production'].includes(environment)||[authorize,serviceRpc,randomCode].some(x=>typeof x!=='function'))throw Error('Missing trusted configuration');
 const respond=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 return async req=>{
  if(req.method!=='POST')return respond({allowed:false,reason:'METHOD'},405);
  try{
   const bearer=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
   if(!bearer||bearer.length>8192)return respond({allowed:false,reason:'AUTH_REQUIRED'},401);
   const raw=await req.text();
   if(raw.length>40000)return respond({allowed:false,reason:'SIZE'},413);
   const b=JSON.parse(raw);
   if(!b||!['quick','room'].includes(b.mode)||typeof b.create!=='boolean'||!Number.isInteger(b.capacity)||b.capacity<2||b.capacity>4||(b.mode==='quick'&&b.capacity!==2))return respond({allowed:false,reason:'INVALID'},400);
   const code=b.create?randomCode():b.code;
   if(typeof code!=='string'||! /^[A-HJ-NP-Z2-9]{8}$/.test(code))return respond({allowed:false,reason:'INVALID'},400);
   const g=await authorize({bearer,signedTransaction:b.signedTransaction});
   if(!g?.allowed||g.environment!==environment)return respond({allowed:false,reason:'PRO_REQUIRED'},403);
   // The identity and expiry are derived exclusively from verified purchase and session.
   const recorded=await serviceRpc('iai_record_grant_v1',{p_user:g.accountId,p_original:g.originalTransactionId,p_env:environment,p_expires:new Date(g.expiresAt).toISOString()});
   if(recorded!==true)return respond({allowed:false,reason:'GRANT_REJECTED'},403);
   const admission=await serviceRpc('iai_admit_v1',{p_user:g.accountId,p_mode:b.mode,p_capacity:b.capacity,p_code:code,p_env:environment,p_create:b.create});
   if(admission?.allowed!==true)return respond({allowed:false,reason:'ADMISSION_REJECTED'},409);
   return respond({allowed:true,roomId:admission.room_id,capacity:admission.capacity,code},200);
  }catch(_){return respond({allowed:false,reason:'UNAVAILABLE'},503);}
 };
}
