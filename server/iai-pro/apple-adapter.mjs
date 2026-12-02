// Server-only adapter. The hosting service must supply Apple's official SDK classes,
// trusted Apple root certificates from its deployment, and a validated Auth session.
// No dependencies downloaded or credentials configured in this branch.
import {BUNDLE, createPurchaseAuthorizer} from './purchase-authorizer.mjs';
export function createApplePurchaseAuthorizer({sdk, roots, environment, appAppleId, appleApi, authenticate}) {
  if(!sdk?.SignedDataVerifier||!Array.isArray(roots)||!roots.length||
     !['Sandbox','Production'].includes(environment)||
     (environment==='Production'&&(!Number.isSafeInteger(appAppleId)||appAppleId<=0))||
     typeof appleApi?.getTransactionInfo!=='function'||typeof authenticate!=='function')
    throw new Error('Apple verification configuration incomplete');
  const env=environment==='Production'?sdk.Environment.PRODUCTION:sdk.Environment.SANDBOX;
  const verifier=new sdk.SignedDataVerifier(roots,true,env,BUNDLE,appAppleId);
  return createPurchaseAuthorizer({environment,authenticate,
    verifyApple:jws=>verifier.verifyAndDecodeTransaction(jws),
    latestApple:async id=>(await appleApi.getTransactionInfo(id)).signedTransactionInfo});
}
