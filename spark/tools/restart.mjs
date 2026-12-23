import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,lstat,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {initializeApp,deleteApp,setLogLevel} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithCredential,signOut,GoogleAuthProvider} from 'firebase/auth';
import {getDatabase,connectDatabaseEmulator,goOffline} from 'firebase/database';
import {getFirestore,connectFirestoreEmulator,setDoc,doc,getDocFromServer,serverTimestamp,terminate} from 'firebase/firestore';
import {FriendsWorld} from '../src/world.mjs';
import {atVault} from '../src/realm.mjs';
import {content} from './content.mjs';
import {json} from './rules.mjs';

const ns='demo-friends-restart',host='127.0.0.1';
const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
const [phase,folder]=process.argv.slice(2);
if(!phase){
  const meta=await lstat('.work');
  assert.ok(meta.isDirectory()&&!meta.isSymbolicLink());
  const output=await mkdtemp('.work/restart-');
  const path=output.replaceAll('\\','/');
  assert.match(path,/^\.work\/restart-[a-z0-9]+$/i);
  for(const step of ['save','restore']){
    const flag=step==='save'?'--export-on-exit':'--import';
    const res=spawnSync(process.execPath,['node_modules/firebase-tools/lib/bin/firebase.js',
      'emulators:exec','--only','auth,database,firestore','--project',ns,'--non-interactive',
      flag+'='+path+'/snapshot','node tools/restart.mjs '+step+' '+path],
      {stdio:'inherit',windowsHide:true,env:{...process.env,CI:'true',FIREBASE_CLI_DISABLE_UPDATE_CHECK:'true'}});
    if(res.error)throw res.error;
    assert.equal(res.status,0,'Failed to '+step+' the isolated emulator state');
  }
  console.log('PASS: five separate player records and solo saves survived emulator restart.');
}else{
  assert.ok(['save','restore'].includes(phase));
  assert.match(folder,/^\.work\/restart-[a-z0-9]+$/i);
  assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,host+':19000');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,host+':19099');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,host+':18080');
  setLogLevel('error');
  const saving=phase==='save';
  const {maps,rulesData}=await content();
  const env=await initializeTestEnvironment({projectId:ns,database:{host,port:19000,rules:json}});
  const clients=[];
  const until=async(fn)=>{
    const start=Date.now();
    while(!fn()){
      assert.ok(Date.now()-start<15000,'Timed out waiting for the isolated test world');
      await wait(40);
    }
  };
  const connect=async i=>{
    const app=initializeApp({projectId:ns,apiKey:'fake-api-key',databaseURL:'https://'+ns+'.firebaseio.com'},crypto.randomUUID());
    const auth=getAuth(app);connectAuthEmulator(auth,'http://'+host+':19099',{disableWarnings:true});
    const db=getDatabase(app);connectDatabaseEmulator(db,host,19000);
    const solo=getFirestore(app);connectFirestoreEmulator(solo,host,18080);
    clients.push({app,auth,db,solo});
    const token=JSON.stringify({sub:'restart'+i,email:'restart'+i+'@example.test',email_verified:true});
    await signInWithCredential(auth,GoogleAuthProvider.credential(token));
    const uid=auth.currentUser.uid;
    const w=new FriendsWorld(db,uid,maps);
    const p=await w.load();
    const name='재접속'+i,kind=i%2?'knight':'elf';
    const save=doc(solo,'saves',uid);
    const data={uid,cls:kind,lv:i+1,charName:'솔로'+i,stateJson:JSON.stringify({coins:50000+i})};
    if(saving){
      assert.equal(p,null);
      await w.create(name,kind);
      await setDoc(save,{...data,updatedAt:serverTimestamp()});
    }else{
      assert.equal(p?.name,name);
      assert.equal(p.kind,kind);
      const {updatedAt,...loaded}=(await getDocFromServer(save)).data();
      assert.ok(updatedAt.toMillis()>0);
      assert.deepEqual(loaded,data);
    }
    await w.join();
    await until(()=>w.ready&&w.zone);
    return w;
  };
  try{
    if(saving)await env.withSecurityRulesDisabled(ctx=>ctx.database().ref('catalog/v1').set(rulesData));
    const team=await Promise.all(Array.from({length:5},(_,i)=>connect(i)));
    await until(()=>team.every(w=>Object.keys(w.peers).length===4));
    // Use distinct balances and positions to detect a reset or a cross-account restore.
    if(saving){
      for(const [i,w] of team.entries()){
        assert.equal(w.p.wallet.coins,100000);
        await w.use('buy_potions');
        w.visit('vault');
        await until(()=>!w.walking&&atVault(w.map,w.p.pos.x,w.p.pos.y));
        await w.vault('coins',1200+i);
        assert.equal(w.p.wallet.coins,98770-i);
        assert.equal(w.p.box.coins,1200+i);
      }
      await writeFile(folder+'/expected.json',JSON.stringify(team.map(w=>w.p)));
    }else{
      const saved=JSON.parse(await readFile(folder+'/expected.json','utf8'));
      for(const [i,w] of team.entries()){
        const {session,...after}=w.p;
        const {session:old,...before}=saved[i];
        assert.notEqual(session,old);
        assert.deepEqual(after,before);
        assert.equal(w.p.wallet.coins,98770-i);
        assert.equal(w.p.box.coins,1200+i);
        assert.equal(w.p.wallet.potions,6);
        await w.vault('coins',1200+i,true);
        assert.equal(w.p.wallet.coins,99970);
        assert.equal(w.p.box.coins,0);
      }
    }
    await Promise.all(team.map(w=>w.leave()));
    console.log(phase,'OK',team.length,'accounts, separate wallets, private vaults, positions and Firestore saves');
  }finally{
    await Promise.all(clients.map(async c=>{await terminate(c.solo);goOffline(c.db);await signOut(c.auth);await deleteApp(c.app);}));
    await env.cleanup();
  }
  process.exit(0);
}
