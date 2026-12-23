export async function projectConfig(){
  if(__LOCAL__){
    if(!['127.0.0.1','localhost'].includes(location.hostname))throw Error('Local emulator only');
    return {projectId:'demo-friends-spark',apiKey:'not-a-real-api-key',appId:'1:123456:web:abcd',
      authDomain:'demo-friends-spark.firebaseapp.com',databaseURL:'https://demo-friends-spark-default-rtdb.firebaseio.com'};
  }
  const project='lineage-friends';
  if(location.protocol!=='https:'||![project+'.firebaseapp.com',project+'.web.app'].includes(location.hostname))throw Error('승인되지 않은 접속 주소입니다.');
  const res=await fetch('/__/firebase/init.json',{cache:'no-store'});
  if(!res.ok)throw Error('Firebase 설정을 불러오지 못했습니다.');
  const raw=await res.json();
  const databaseURL='https://'+project+'-default-rtdb.asia-southeast1.firebasedatabase.app';
  if(raw.projectId!==project||raw.authDomain!==project+'.firebaseapp.com'||
     !raw.appId?.startsWith('1:96898225404:web:')||!raw.apiKey||
     (raw.databaseURL&&raw.databaseURL.replace(/\/$/,'')!==databaseURL))throw Error('Firebase 프로젝트가 일치하지 않습니다.');
  const {apiKey,appId,projectId,authDomain}=raw;
  return {apiKey,appId,projectId,authDomain,databaseURL,firestoreDatabaseId:'(default)'};
}
