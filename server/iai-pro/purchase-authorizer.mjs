// Server only. Never ship in www. No client-supplied entitlement/identity/environment.
export const BUNDLE = 'jp.signlink.Iai';
export const PRODUCT = 'jp.signlink.Iai.pro';
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const txid = v => typeof v === 'string' && /^[0-9]{1,32}$/.test(v);
const jws = v => typeof v === 'string' && v.length <= 32768 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v);
const denied = reason => ({allowed:false,reason});
function inspect(t, env, account, now) {
  if (!t || t.bundleId !== BUNDLE || t.productId !== PRODUCT || t.environment !== env ||
      t.type !== 'Non-Consumable' || !txid(t.transactionId) || !txid(t.originalTransactionId))
    return 'WRONG_TRANSACTION';
  if (t.revocationDate != null || t.revocationReason != null || t.isUpgraded === true)
    return 'REVOKED';
  // No implicit claim of legacy purchases or family-shared transactions.
  if (t.inAppOwnershipType !== 'PURCHASED') return 'OWNERSHIP_UNSUPPORTED';
  if (!uuid(t.appAccountToken) || t.appAccountToken.toLowerCase() !== account.toLowerCase())
    return 'ACCOUNT_BINDING_REQUIRED';
  if (!Number.isSafeInteger(t.signedDate) || t.signedDate <= 0 || t.signedDate > now + 60000)
    return 'BAD_SIGNED_DATE';
  return null;
}
// authenticate must validate a real server-side session and return its immutable account UUID.
// verifyApple must use Apple's pinned roots and SignedDataVerifier, with online checks.
// latestApple must call App Store Server API in the configured environment, never trust client input.
// This authorizes purchase eligibility only; no room token is minted here.
export function createPurchaseAuthorizer({authenticate,verifyApple,latestApple,environment,clock=Date.now}={}) {
  if (!['Sandbox','Production'].includes(environment) ||
      [authenticate,verifyApple,latestApple,clock].some(v=>typeof v!=='function'))
    throw new Error('IAI authorization dependencies missing');
  return async ({bearer,signedTransaction}={})=>{
    try {
      if (typeof bearer !== 'string' || !bearer || bearer.length > 8192) return denied('AUTH_REQUIRED');
      const user = await authenticate(bearer);
      if (!uuid(user?.id)) return denied('AUTH_REQUIRED');
      if (!jws(signedTransaction)) return denied('BAD_EVIDENCE');
      const t = await verifyApple(signedTransaction);
      let reason=inspect(t,environment,user.id,clock());
      if(reason)return denied(reason);
      const freshJws=await latestApple(t.transactionId);
      if(!jws(freshJws))return denied('APPLE_STATUS_UNAVAILABLE');
      const latest=await verifyApple(freshJws);
      reason=inspect(latest,environment,user.id,clock());
      if(reason)return denied(reason);
      if(latest.transactionId!==t.transactionId||latest.originalTransactionId!==t.originalTransactionId)
        return denied('TRANSACTION_MISMATCH');
      return {allowed:true,accountId:user.id,originalTransactionId:latest.originalTransactionId,environment,expiresAt:clock()+60000};
    } catch (_) {return denied('VERIFICATION_FAILED');}
  };
}
