// Node 22 server-only runtime wiring. Do not import from the mobile/web bundle.
// The host supplies the pinned Apple SDK and trusted Apple DER roots.
// No purchase evidence or key material is logged.
import {randomBytes} from 'node:crypto';
import {createApplePurchaseAuthorizer} from './apple-adapter.mjs';
import {createAdmissionHandler} from './admission-handler.mjs';
const PROJECT='https://siivncidktbuyqwsjeqd.supabase.co';
const BUNDLE='jp.signlink.Iai';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function createRuntime({sdk,roots,env=process.env,fetcher=fetch}={}){
 const {IAI_APPLE_ENV:environment,IAI_APPLE_KEY_ID:keyId,IAI_APPLE_ISSUER_ID:issuerId,IAI_APPLE_PRIVATE_KEY:signingKey,IAI_APPLE_APP_ID:appId,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:service}=env;
 if(!sdk?.AppStoreServerAPIClient||!['Sandbox','Production'].includes(environment)||!keyId||!uuid(issuerId)||!signingKey?.includes('BEGIN PRIVATE KEY')||!pub?.startsWith('sb_publishable_')||!service||service===pub||!Array.isArray(roots)||!roots.length)throw Error('IAI runtime configuration incomplete');
 const appleApi=new sdk.AppStoreServerAPIClient(signingKey,keyId,issuerId,BUNDLE,environment==='Sandbox'?sdk.Environment.SANDBOX:sdk.Environment.PRODUCTION);
 const call=async(path,headers,body)=>{
  const r=await fetcher(PROJECT+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Upstream rejected');
  return r.json();
 };
 const serviceRpc=(name,args)=>call('/rest/v1/rpc/'+name,{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},args);
 const authenticate=async bearer=>{
  if(bearer.split('.').length!==3)return null;
  // Auth server validates signature before any claim is used.
  const u=await call('/auth/v1/user',{apikey:pub,Authorization:'Bearer '+bearer});
  if(!uuid(u?.id)||u.is_anonymous===true)return null;
  const c=JSON.parse(Buffer.from(bearer.split('.')[1],'base64url').toString('utf8'));
  if(c.sub!==u.id||c.role!=='authenticated'||c.is_anonymous===true||!uuid(c.session_id)||!Number.isFinite(c.exp)||c.exp*1000<=Date.now())return null;
  if(await serviceRpc('iai_check_session_v1',{p_user:u.id,p_session:c.session_id})!==true)return null;
  return {id:u.id};
 };
 const authorize=createApplePurchaseAuthorizer({sdk,roots,environment,appAppleId:appId?Number(appId):undefined,appleApi,authenticate});
 return createAdmissionHandler({authorize,serviceRpc,environment,randomCode:()=>Array.from(randomBytes(8),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('')});
}
