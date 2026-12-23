// Deployment-only configuration: this copy must never access the upstream Firebase project.
const OLD_PROJECT='skilled-hub-dg33w';
const fields=['apiKey','appId','authDomain','projectId','messagingSenderId','storageBucket','measurementId'];
export function loadOwnedFirebase(env=process.env){
 let raw;
 try{raw=JSON.parse(env.FIREBASE_WEB_CONFIG||'');}catch{throw Error('FIREBASE_WEB_CONFIG must contain the new project web app JSON');}
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!fields.includes(k)))throw Error('Only public Firebase Web SDK configuration fields are accepted');
 for(const key of ['apiKey','appId','authDomain','projectId'])if(typeof raw[key]!=='string'||!raw[key])throw Error('Missing Firebase web config field '+key);
 const {projectId,authDomain,apiKey,appId}=raw;
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||projectId===OLD_PROJECT||projectId!==env.ONLINE_FIREBASE_PROJECT)throw Error('Firebase project must be the new, explicitly selected project');
 if(authDomain!==projectId+'.firebaseapp.com'||!/^AIza[\w-]{30,45}$/.test(apiKey)||!/^1:\d+:web:[a-z0-9]+$/i.test(appId))throw Error('Firebase Web SDK configuration is invalid');
 const config=Object.fromEntries(fields.filter(k=>typeof raw[k]==='string'&&raw[k].length<256).map(k=>[k,raw[k]]));
 if(config.messagingSenderId&&appId.split(':')[1]!==config.messagingSenderId)throw Error('Firebase sender/app mismatch');
 if(config.storageBucket&&![projectId+'.appspot.com',projectId+'.firebasestorage.app'].includes(config.storageBucket))throw Error('Firebase storage project mismatch');
 if(env.ONLINE_FIRESTORE_DATABASE&&env.ONLINE_FIRESTORE_DATABASE!=='(default)')throw Error('Use the new project default Firestore database');
 return Object.freeze({...config,firestoreDatabaseId:'(default)'});
}
export function ownedOnlineSettings(env,config){
 if(config.projectId!==env.ONLINE_FIREBASE_PROJECT)throw Error('Firebase project mismatch');
 const allowed=[...new Set((env.ONLINE_ALLOWED_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean))];
 if(!allowed.length||allowed.length>5||allowed.some(x=>!/^\S+@\S+\.\S+$/.test(x)))throw Error('Specify one to five friend Google account emails');
 if(typeof env.ONLINE_ROOM_CODE!=='string'||env.ONLINE_ROOM_CODE.length<16)throw Error('Configure ONLINE_ROOM_CODE as a secret with at least 16 characters');
 return {project:config.projectId,database:'(default)',allowed,code:env.ONLINE_ROOM_CODE};
}
