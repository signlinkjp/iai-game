import test from 'node:test';
import assert from 'node:assert/strict';
import {createPurchaseAuthorizer,BUNDLE,PRODUCT} from '../server/iai-pro/purchase-authorizer.mjs';
const account='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',now=1800000000000;
const tx={"bundleId":"jp.signlink.Iai","productId":"jp.signlink.Iai.pro","environment":"Sandbox","type":"Non-Consumable","transactionId":"1001","originalTransactionId":"1001","inAppOwnershipType":"PURCHASED","appAccountToken":"11111111-1111-4111-8111-111111111111","signedDate":1799999999000};
const scenarios=[
 ['valid',{}, {},true],
 ['no login',{authenticate:async()=>null},{},false],
 ['malformed JWS',{}, {signedTransaction:'bad'},false],
 ['tampered JWS',{verifyApple:async()=>{throw Error('invalid signature')}},{},false],
 ['wrong bundle',{original:{bundleId:'other'}},{},false],
 ['wrong product',{original:{productId:'other'}},{},false],
 ['environment mismatch',{original:{environment:'Production'}},{},false],
 ['consumable',{original:{type:'Consumable'}},{},false],
 ['different account',{original:{appAccountToken:other}},{},false],
 ['legacy unbound',{original:{appAccountToken:undefined}},{},false],
 ['family shared',{original:{inAppOwnershipType:'FAMILY_SHARED'}},{},false],
 ['revoked',{original:{revocationDate:now-100}},{},false],
 ['refunded later',{fresh:{revocationDate:now-100}},{},false],
 ['transaction mismatch',{fresh:{transactionId:'1002'}},{},false],
 ['Apple API unavailable',{latestApple:async()=>{throw Error('network')}},{},false],
 ['missing fresh response',{latestApple:async()=>null},{},false],
 ['future signedDate',{original:{signedDate:now+61000}},{},false],
 ['no session',{}, {bearer:''},false],
];
for(const [name,o,input,want] of scenarios)test(name,async()=>{
 const auth=createPurchaseAuthorizer({authenticate:o.authenticate||(async()=>({id:account})),verifyApple:o.verifyApple||(async v=>({...tx,...(v==='a.b.c'?o.original:o.fresh)})),latestApple:o.latestApple||(async()=>'x.y.z'),environment:'Sandbox',clock:()=>now});
 const res=await auth({bearer:'test-session',signedTransaction:'a.b.c',...input});
 assert.equal(res.allowed,want);
 if(want)assert.equal(res.expiresAt,now+60000);else{assert.equal(res.accountId,undefined);assert.equal(res.expiresAt,undefined);}
});
