import test from 'node:test';
import assert from 'node:assert/strict';
import {loadOwnedFirebase,ownedOnlineSettings} from '../server/owned-config.mjs';
const web={projectId:'test-new-project',authDomain:'test-new-project.firebaseapp.com',apiKey:'AIza'+'A'.repeat(35),appId:'1:1234:web:abc123',messagingSenderId:'1234'};
const env={FIREBASE_WEB_CONFIG:JSON.stringify(web),ONLINE_FIREBASE_PROJECT:web.projectId,ONLINE_ALLOWED_EMAILS:'one@example.com,two@example.com',ONLINE_ROOM_CODE:'test-only-1234567890'};
test('separate project configuration must explicitly match public web SDK and default database',()=>{
 const config=loadOwnedFirebase(env);assert.equal(config.projectId,web.projectId);assert.equal(config.firestoreDatabaseId,'(default)');
 assert.deepEqual(ownedOnlineSettings(env,config).allowed,['one@example.com','two@example.com']);
 for(const patch of [{ONLINE_FIREBASE_PROJECT:'different-project'},{ONLINE_FIRESTORE_DATABASE:'other'},{FIREBASE_WEB_CONFIG:''},{FIREBASE_WEB_CONFIG:JSON.stringify({...web,private_key:'not-allowed'})}])assert.throws(()=>loadOwnedFirebase({...env,...patch}));
 const old={...web,projectId:'skilled-hub-dg33w',authDomain:'skilled-hub-dg33w.firebaseapp.com'};
 assert.throws(()=>loadOwnedFirebase({...env,ONLINE_FIREBASE_PROJECT:old.projectId,FIREBASE_WEB_CONFIG:JSON.stringify(old)}));
});
test('online access refuses an empty or oversized allowlist and weak room code',()=>{
 const config=loadOwnedFirebase(env);
 for(const patch of [{ONLINE_ALLOWED_EMAILS:''},{ONLINE_ALLOWED_EMAILS:Array.from({length:6},(_,i)=>i+'@example.com').join(',')},{ONLINE_ROOM_CODE:'short'}])assert.throws(()=>ownedOnlineSettings({...env,...patch},config));
});
