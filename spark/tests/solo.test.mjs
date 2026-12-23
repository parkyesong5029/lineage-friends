import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {serverTimestamp,setLogLevel} from 'firebase/firestore';
setLogLevel('silent');
test('Solo saves are owner-only, schema-checked, and cannot write to the multiplayer world',async()=>{
  const env=await initializeTestEnvironment({projectId:'demo-friends-solo',firestore:{
    host:'127.0.0.1',port:18080,rules:await readFile(new URL('../../firestore.rules',import.meta.url),'utf8')}});
  try{
    await env.clearFirestore();
    const claims={email_verified:true,firebase:{sign_in_provider:'google.com',identities:{}}};
    const db=env.authenticatedContext('alice',claims).firestore();
    const other=env.authenticatedContext('bravo',claims).firestore();
    const unauth=env.unauthenticatedContext().firestore();
    const save={uid:'alice',stateJson:'{}',cls:'elf',charName:'하늘',lv:1,updatedAt:serverTimestamp()};
    await assertSucceeds(db.doc('saves/alice').set(save));
    await assertSucceeds(db.doc('saves/alice').get());
    await assertFails(other.doc('saves/alice').get());
    await assertFails(unauth.doc('saves/alice').get());
    await assertFails(other.doc('saves/alice').set(save));
    await assertFails(db.collection('saves').get());
    await assertFails(db.doc('saves/alice').set({...save,lv:100}));
    await assertFails(db.doc('saves/alice').set({...save,uid:'mallory'}));
    await assertFails(db.doc('saves/alice').set({...save,cheat:true}));
    await assertFails(db.doc('onlineWorlds/friends-v1').set(save));
    await assertFails(db.doc('onlineWorlds/friends-v1').get());
    await assertFails(env.authenticatedContext('alice',{email_verified:false}).firestore().doc('saves/alice').get());
    await assertSucceeds(db.doc('saves/alice').delete());
  }finally{await env.cleanup();}
});
