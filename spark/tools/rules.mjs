import {writeFileSync} from 'node:fs';
import {classes,bag,prices,seed,limit,ENTRY,HOME,XP52,TRADE_TTL,ATTACK_MS,BUFF_MS,HASTE_ATTACK_MS,BRAVE_BONUS,LEGACY_OPTIONAL_WALLET,LEGACY_OPTIONAL_BOX} from '../src/realm.mjs';

// Rules are generated as declarative expressions so every consumable has an
// explicit before/after balance check, including fields not changed by an action.
const google="auth != null && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com'";
const all=(...xs)=>'('+xs.flat().join(' && ')+')';
const any=(...xs)=>'('+xs.flat().join(' || ')+')';
const uid='auth.uid';
const k=(at,path)=>`${at}.child('${path}')`;
const child=(at,path)=>`${at}.child(${path})`;
const val=(at,path)=>`${k(at,path)}.val()`;
const val0=(at,path,opt)=>(opt.includes(path)?`(${k(at,path)}.exists() ? ${val(at,path)} : 0)`:val(at,path));
const field=at=>p=>val(at,p);
const n=field('newData'),o=p=>val0('data',p,LEGACY_OPTIONAL_WALLET);
const n0=p=>val0('newData',p,LEGACY_OPTIONAL_WALLET);
const batch=depth=>'newData'+'.parent()'.repeat(depth);
const record=(root,collection,id)=>child(k(root,collection),id);
const char=(id,root='root')=>record(root,'characters',id);
const spec=z=>record('root','catalog/v1',z);
const q=list=>JSON.stringify(list).replaceAll('"',"'");
const has=(names,at='newData')=>`${at}.hasChildren(${q(names)})`;
const only=names=>({...Object.fromEntries(names.map(f=>[f,{'.validate':true}])), '$other':{'.validate':false}});
const oneOf=(v,list)=>any(list.map(s=>`${v} === '${s}'`));
const idCheck=v=>`${v}.matches(/^[a-z0-9-]{16,40}$/)`;
const inRange=(v,l,h)=>`${v} >= ${l} && ${v} <= ${h}`;
const integer=(at,v,l,h)=>all(`${k(at,v)}.isNumber()`,`${val(at,v)} % 1 === 0`,inRange(val(at,v),l,h));
const optInteger=(at,v,l,h,opt)=>(opt.includes(v)?any(`!${k(at,v)}.exists()`,integer(at,v,l,h)):integer(at,v,l,h));
const same=(fields)=>fields.map(f=>`${n(f)} === ${o(f)}`);
const sameOpt=(fields,opt)=>fields.map(f=>`${val0('newData',f,opt)} === ${val0('data',f,opt)}`);
const entry=(at)=>all(['x','y'].map(axis=>inRange(`(${val(at,axis)} - ${val(spec(val(at,'z')),'spawn/'+axis)})`,-2,2)));
const worldCell=(z,x,y)=>`${child(k(spec(z),'open'),`${x} + '_' + ${y}`)}.exists()`;
const fresh=at=>all(
  Object.keys(bag).map(f=>`${val0(at,'box/'+f,LEGACY_OPTIONAL_BOX.map(x=>'box/'+x))} === 0`),`${val(at,'box/at')} === now`,
  Object.entries(seed).map(([f,v])=>`${val0(at,'wallet/'+f,LEGACY_OPTIONAL_WALLET.map(x=>'wallet/'+x))} === ${v}`),
  `${val(at,'wallet/at')} === now`,`${val(at,'wallet/op')} === 'create'`,`${val(at,'wallet/ref')} === '-'`,
  `${val(at,'wallet/actor')} === ${val(at,'session')}`,
  `${val(at,'pos/z')} === '${HOME}'`,entry(k(at,'pos')),`${val(at,'pos/t')} === now`,`${val(at,'born')} === now`
);
const names=(at,s)=>record(at,'names',`${s}.toLowerCase()`);
const link=(id,root='root')=>record(root,'links',id);
const room=(z,root='root')=>record(root,'zones',z);
const live=(z,id,sid,root='root')=>child(record(room(z,root),'live',id),sid);
const owns=all(google,`${uid} === $u`);
const avatarFields=['name','kind','session','cid','previous','born','wallet','pos','box'];
const profile={
  '.read':owns,
  '.write':all(owns,'newData.exists()'),
  '.validate':all(has(avatarFields),`${k('newData','name')}.isString()`,`${n('name')}.matches(/^[가-힣A-Za-z0-9_]{1,12}$/)`,
    idCheck(n('session')),idCheck(n('cid')),oneOf(n('kind'),Object.keys(classes)),
    `${names(batch(2),n('name'))}.val() === $u`,
    any(
      all('!data.exists()',`${n('previous')} === '-'`,fresh('newData')),
      all('data.exists()',same(['name','kind','cid','previous','born'])),
      all('data.exists()',`${n('cid')} !== ${o('cid')}`,`${n('previous')} === ${o('cid')}`,
        `${n('born')} > ${o('born')}`,`!${link('$u')}.exists()`,
        any(`${n('name')}.toLowerCase() === ${o('name')}.toLowerCase()`,`!${names(batch(2),o('name'))}.exists()`),fresh('newData'))
    )
  ),
  ...only(avatarFields)
};
const isFresh=`(!data.exists() || ${val('newData.parent()','cid')} !== ${val('data.parent()','cid')})`;
const zone=n('z'),x=n('x'),y=n('y'),oldX=o('x'),oldY=o('y');
const afterWallet=k('newData.parent()','wallet');
profile.pos={
  '.validate':all(has(['x','y','z','d','t']),integer('newData','x',2,37),integer('newData','y',2,37),
    integer('newData','d',0,7),`${n('t')} === now`,worldCell(zone,x,y),
    `!${link('$u')}.exists()`,
    any(isFresh,all(`${zone} === ${o('z')}`,`now >= ${o('t')} + 170`,
      inRange(`(${x} - ${oldX})`,-1,1),inRange(`(${y} - ${oldY})`,-1,1),
      worldCell(zone,x,oldY),worldCell(zone,oldX,y)),
      all(`${zone} !== ${o('z')}`,entry('newData'),`${val(afterWallet,'at')} === now`,
        `${val(afterWallet,'at')} > ${val('data.parent()','wallet/at')}`,
        `${val(afterWallet,'op')} === 'warp'`,`${val(afterWallet,'ref')} === ${zone}`))),
  ...only(['x','y','z','d','t'])
};
const boxFields=Object.keys(bag);
const reqBoxFields=boxFields.filter(f=>!LEGACY_OPTIONAL_BOX.includes(f));
profile.box={
  '.validate':all(has([...reqBoxFields,'at']),boxFields.map(f=>optInteger('newData',f,0,limit[f],LEGACY_OPTIONAL_BOX)),
    `${n('at')} === now`,any(isFresh,all(
      `now > ${o('at')}`,`${val('newData.parent()','wallet/op')} === 'store'`,
      `${val('newData.parent()','wallet/at')} === now`,`${val('data.parent()','wallet/at')} < now`))),
  ...only([...boxFields,'at'])
};
const session=val('data.parent()','session');
const wfields=[...Object.keys(seed),'op','ref','at','actor'];
const reqWalletFields=wfields.filter(f=>!LEGACY_OPTIONAL_WALLET.includes(f));
const delta=(changes={})=>Object.keys(seed).map(f=>`${n0(f)} === ${changes[f]??o(f)}`);
const previousZone=val('data.parent()','pos/z');
const atTown=`${child(k(spec(previousZone),'shop'),val('data.parent()','pos/x')+" + '_' + "+val('data.parent()','pos/y'))}.exists()`;
const op=(name,guards,changes)=>all(`${n('op')} === '${name}'`,guards,delta(changes));
const capped=(v,cap)=>`((${v}) > ${cap} ? ${cap} : (${v}))`;
const floor0=v=>`((${v}) < 0 ? 0 : (${v}))`;
const atVault=atTown.replace('shop','vault');
const hpLimit=lv=>`(112 + 8 * ${lv})`,mpLimit=lv=>`(38 + 2 * ${lv})`;
const currentHP=hpLimit(o('lv'));
const boxNow=p=>val0(k('newData.parent()','box'),p,LEGACY_OPTIONAL_BOX);
const boxBefore=p=>val0(k('data.parent()','box'),p,LEGACY_OPTIONAL_BOX);
const storeChanges=Object.fromEntries(boxFields.map(f=>[f,`(${o(f)} + ${boxBefore(f)} - ${boxNow(f)})`]));
const walletActions=[
  op('store',[atVault,`!${link('$u')}.exists()`,`${boxNow('at')} === now`,`${boxBefore('at')} < now`,
    oneOf(n('ref'),boxFields),...boxFields.map(f=>`(${n('ref')} === '${f}' ? ${n0(f)} !== ${o(f)} : ${n0(f)} === ${o(f)})`)],storeChanges),
  op('potion',[`${o('hp')} < ${currentHP}`,`${o('hp')} > 0`],{hp:capped(`${o('hp')} + 55`,currentHP),potions:`${o('potions')} - 1`}),
  op('orange',[`${o('hp')} < ${currentHP}`,`${o('hp')} > 0`],{hp:capped(`${o('hp')} + 135`,currentHP),orangePotions:`${o('orangePotions')} - 1`}),
  op('clear',[`${o('hp')} < ${currentHP}`,`${o('hp')} > 0`],{hp:capped(`${o('hp')} + 295`,currentHP),clearPotions:`${o('clearPotions')} - 1`}),
  op('mpPotion',[`${o('mp')} < ${mpLimit(o('lv'))}`,`${o('hp')} > 0`],{mp:capped(`${o('mp')} + 65`,mpLimit(o('lv'))),mpPotions:`${o('mpPotions')} - 1`}),
  op('haste',[`${o('hp')} > 0`],{hasteUntil:'now',greenPotions:`${o('greenPotions')} - 1`}),
  op('brave',[`${o('hp')} > 0`],{braveUntil:'now',bravePotions:`${o('bravePotions')} - 1`}),
  op('morph',[`${o('xp')} >= ${XP52}`],{morph:'now',morphScroll:`${o('morphScroll')} - 1`}),
  op('restore',[atTown],{hp:currentHP,mp:mpLimit(o('lv'))}),
  op('sell',[atTown],{ore:`${o('ore')} - 1`,coins:`${o('coins')} + 95`}),
  ...Object.entries(prices).map(([f,cost])=>op('buy_'+f,[atTown],{[f]:`${o(f)} + 1`,coins:`${o('coins')} - ${cost}`})),
  ...Object.entries(prices).map(([f,cost])=>op('buy10_'+f,[atTown],{[f]:`${o(f)} + 10`,coins:`${o('coins')} - ${cost*10}`})),
  ...Object.entries(prices).map(([f,cost])=>op('sell_'+f,[atTown],{[f]:`${o(f)} - 1`,coins:`${o('coins')} + ${cost}`})),
  op('blade',[`${o('blade')} < 9`],{blade:`${o('blade')} + 1`,bladeScroll:`${o('bladeScroll')} - 1`}),
  op('armor',[`${o('armor')} < 9`],{armor:`${o('armor')} + 1`,armorScroll:`${o('armorScroll')} - 1`}),
  op('warp',[`${val('newData.parent()','pos/z')} === ${n('ref')}`,`${n('ref')} !== ${previousZone}`,
    `${val('newData.parent()','pos/t')} === now`,`${val('newData.parent()','pos/t')} > ${val('data.parent()','pos/t')}`],
    {passes:`(${n('ref')} === '${HOME}' ? ${o('passes')} : ${o('passes')} - 1)`})
];
// The server applies the only accepted damage, kill reward and respawn window.
// A mob and a wallet always advance together in the same multi-location write.
const mob=(root,z,id)=>record(room(z,root),'mobs',id);
const nextMob=mob(batch(3),previousZone,n('ref'));
const prevMob=mob('root',previousZone,n('ref'));
const table=record(spec(previousZone),'mobs',n('ref'));
const up=`${n('lv')} > ${o('lv')}`;
const kill=`${val(nextMob,'hp')} === 0`;
const hasted=`(${o('hasteUntil')} > 0 && ${o('hasteUntil')} + ${BUFF_MS} > now)`;
walletActions.push(all(oneOf(n('op'),['strike','cast']),
  `${o('hp')} > 0`,`(${n('op')} !== 'cast' || ${o('mp')} >= 4)`,
  `now >= ${o('at')} + (${hasted} ? ${HASTE_ATTACK_MS-120} : ${ATTACK_MS-120})`,
  `${val(nextMob,'at')} === now`,`${val(nextMob,'by')} === $u`,
  `(!${prevMob}.exists() || ${val(prevMob,'at')} < now)`,
  `${table}.exists()`,
  delta({
    lv:n('lv'),hp:`(${up} ? ${hpLimit(n('lv'))} : ${kill} ? ${o('hp')} : ${floor0(`${o('hp')} - ${floor0(`${val(table,'attack')} - ${o('armor')} * 2`)}`)})`,
    mp:`(${up} ? ${mpLimit(n('lv'))} : ${n('op')} === 'cast' ? ${o('mp')} - 4 : ${o('mp')})`,
    coins:`(${kill} ? ${o('coins')} + ${val(table,'gold')} : ${o('coins')})`,
    xp:`(${kill} && (${val(table,'passive')} !== true || ${o('lv')} < 5) ? ${o('xp')} + ${val(table,'xp')} : ${o('xp')})`,
    ore:`(${kill} && ${val(table,'gold')} > 0 ? ${o('ore')} + 1 : ${o('ore')})`
  })
));
const dealAt=(root,id)=>record(root,'deals',id);
const priorDeal=dealAt('root',n('ref')), doneDeal=dealAt(batch(3),n('ref'));
const party=['a','b'],tradeFields=Object.keys(bag);
const optDealAmounts=party.flatMap(side=>LEGACY_OPTIONAL_BOX.map(f=>side+'_'+f));
const tradeChanges={};
for(const f of Object.keys(bag)){
  const a=val0(priorDeal,'a_'+f,optDealAmounts), b=val0(priorDeal,'b_'+f,optDealAmounts);
  tradeChanges[f]=`(${o(f)} + ($u === ${val(priorDeal,'a')} ? ${b} - ${a} : ${a} - ${b}))`;
}
const tradeWallet=op('trade',[
  `${val(doneDeal,'phase')} === 'done'`,`${val(doneDeal,'at')} === now`,
  `${val(priorDeal,'phase')} !== 'done'`,`${priorDeal}.exists()`,
  `($u === ${val(priorDeal,'a')} || $u === ${val(priorDeal,'b')})`,
  `${n('actor')} === ${val(char(uid),'session')}`
],tradeChanges);
profile.wallet={
  '.write':all(google,'newData.exists()',`${n('op')} === 'trade'`),
  '.validate':all(has(reqWalletFields),
    `${n('xp')} >= ${n('lv')} * (${n('lv')} - 1) * 50`,`${n('xp')} < ${n('lv')} * (${n('lv')} + 1) * 50`,`${n('lv')} >= 1`,
    `${n('hp')} <= ${hpLimit(n('lv'))}`,`${n('mp')} <= ${mpLimit(n('lv'))}`,
    Object.entries(limit).map(([f,max])=>optInteger('newData',f,0,max,LEGACY_OPTIONAL_WALLET)),
    `newData.child('ref').isString()`,`${n('ref')}.matches(/^[A-Za-z0-9_-]{1,48}$/)`,`${n('at')} === now`,
    any(isFresh,all(`now > ${o('at')}`,any(tradeWallet,
      all(`$u === ${uid}`,`${n('actor')} === ${session}`,`!${link('$u')}.exists()`,any(walletActions)))))),
  ...only(wfields)
};
const combatant=char(uid), w=field(k(char(uid,batch(4)),'wallet'));
const stats=record(spec('$z'),'mobs','$mob');
const pos=field(k(combatant,'pos'));
const reach=`${child(k(stats,'reach'),`${pos('x')} + '_' + ${pos('y')}`)}.val()`;
const braveBonus=`((${k(combatant,'wallet/braveUntil')}.exists() && ${val(combatant,'wallet/braveUntil')} > 0 && ${val(combatant,'wallet/braveUntil')} + ${BUFF_MS} > now) ? ${BRAVE_BONUS} : 0)`;
const damage=`((${w('op')} === 'cast' ? (${val(combatant,'kind')} === 'wizard' ? 32 : 20) : (${val(combatant,'kind')} === 'knight' ? 17 : 14)) + ${val(combatant,'wallet/blade')} * 3 + (${val(combatant,'wallet/lv')} - ${val(combatant,'wallet/lv')} % 3) / 3 + ${braveBonus})`;
const healed=capped(`${o('hp')} + (${n('tick')} - ${o('tick')}) / 1000 * ${val(stats,'regen')}`,val(stats,'hp'));
const mobHealth=`((!data.exists() || ${o('hp')} === 0) ? ${val(stats,'hp')} : (${val(stats,'regen')} > 0 ? ${healed} : ${o('hp')}))`;
const monster={
  '.write':all(google,'newData.exists()',`${pos('z')} === $z`,`${stats}.exists()`),
  '.validate':all(has(['hp','at','by','tick']),
    `${n('tick')} % 1000 === 0`,`${n('tick')} <= now + 150`,`${n('tick')} > now - 2300`,
    `(!${k('data','tick')}.exists() || ${n('tick')} >= ${o('tick')})`,`${n('at')} === now`,`${n('by')} === auth.uid`,
    `(!data.exists() || (${o('at')} < now && (${o('hp')} > 0 || now >= ${o('at')} + ${val(stats,'cooldown')} + (${o('at')} % (${val(stats,'spread')} + 1)))))`,
    `${w('at')} === now`,`${val(combatant,'wallet/at')} < now`,`${w('ref')} === $mob`,oneOf(w('op'),['strike','cast']),
    `${reach} >= 1`,`${reach} <= (${w('op')} === 'cast' ? 2 : (${val(combatant,'kind')} === 'elf' ? 3 : 1))`,
    `${n('hp')} === ${floor0(`${mobHealth} - ${damage}`)}`),
  ...only(['hp','at','by','tick'])
};

const pubKeys=['n','k','x','y','d','h','q','m','t'];
const me=field(char('$u',batch(5)));
const presence={
  '.write':owns,
  '.validate':all(has(pubKeys),`${me('session')} === $sid`,`${me('pos/z')} === $z`,`${n('t')} === now`,
    Object.entries({n:'name',k:'kind',x:'pos/x',y:'pos/y',d:'pos/d',h:'wallet/hp',q:'wallet/xp',m:'wallet/morph'})
      .map(([f,path])=>`${n(f)} === ${me(path)}`)),
  ...only(pubKeys)
};
const inMap=all(google,`${val(char(uid),'pos/z')} === $z`);
const message={
  '.write':all(owns,inMap,'newData.exists()'),
  '.validate':all(has(['n','text','t']),`${n('n')} === ${val(char(uid),'name')}`,`${n('t')} === now`,
    `(!data.exists() || now >= ${o('t')} + 700)`,
    `newData.child('text').isString()`,`${n('text')}.length > 0`,`${n('text')}.length <= 90`),
  ...only(['n','text','t'])
};
// Older clients must never publish an unrecognised whisper as zone chat.
const publicMessage={...message,'.validate':all(message['.validate'],"!newData.child('text').val().beginsWith('/')")};
const present=id=>`${live('$z',id,val(char(id),'session'))}.exists()`;
const whisper={
  ...message,
  '.write':all(owns,any('!newData.exists()',all(inMap,'$to !== $u',present('$u'),present('$to'),
    `${val(char('$to'),'pos/z')} === $z`)))
};
const amounts=party.flatMap(side=>tradeFields.map(f=>side+'_'+f));
const reqAmounts=amounts.filter(f=>!optDealAmounts.includes(f));
const fixed=['a','b','sa','sb','z'];
const dealFields=[...fixed,...amounts,'phase','rev','at'];
const reqDealFields=[...fixed,...reqAmounts,'phase','rev','at'];
const dealN0=f=>val0('newData',f,optDealAmounts);
const actor=side=>`auth.uid === ${n(side)}`;
const phase=p=>`${n('phase')} === '${p}'`;
const was=p=>`${o('phase')} === '${p}'`;
const member=(at='data')=>any(party.map(side=>`${uid} === ${val(at,side)}`));
const normal=all(party.map(side=>`${val(char(n(side)),'pos/z')} === ${n('z')}`),
  party.map(side=>`${val(char(n(side)),'wallet/hp')} > 0`),
  party.map(side=>`${val(char(n(side)),'session')} === ${n('s'+side)}`),
  party.map(side=>`${live(n('z'),n(side),n('s'+side))}.exists()`),
  ['x','y'].map(axis=>inRange(`(${val(char(n('a')),'pos/'+axis)} - ${val(char(n('b')),'pos/'+axis)})`,-2,2)));
const sufficient=party.flatMap(side=>tradeFields.map(f=>`${dealN0(side+'_'+f)} <= ${val0(char(n(side)),'wallet/'+f,LEGACY_OPTIONAL_WALLET.map(x=>'wallet/'+x))}`));
const validLink=side=>`${link(n(side),batch(2))}.val() === $id`;
const startDeal=all('!data.exists()',actor('a'),phase('request'),`${n('rev')} === 0`,normal,
  party.map(side=>`!${link(n(side))}.exists()`),party.map(validLink),amounts.map(f=>`${dealN0(f)} === 0`));
const endLinks=party.map(side=>`!${link(n(side),batch(2))}.exists()`);
const closeDeal=all(phase('void'),sameOpt(amounts,optDealAmounts),endLinks);
const accepted=oneOf(o('phase'),['offer','lockA','lockB']);
const finishDeal=all(phase('done'),any(all(was('lockA'),actor('b')),all(was('lockB'),actor('a'))),
  sameOpt(amounts,optDealAmounts),sufficient,endLinks,party.map(side=>{
    const after=field(k(char(n(side),batch(2)),'wallet'));
    return all(`${after('op')} === 'trade'`,`${after('ref')} === $id`,`${after('at')} === now`,
      `${val(char(n(side)),'wallet/at')} < now`);
  }));
const negotiate=all(party.map(validLink),any(
  all(was('request'),actor('b'),phase('offer'),sameOpt(amounts,optDealAmounts)),
  all(accepted,phase('offer'),sufficient,any(party.map(side=>all(actor(side),sameOpt(amounts.filter(f=>!f.startsWith(side+'_')),optDealAmounts))))),
  all(was('offer'),sameOpt(amounts,optDealAmounts),sufficient,any(amounts.map(f=>`${dealN0(f)} > 0`)),
    any(all(phase('lockA'),actor('a')),all(phase('lockB'),actor('b'))))
));
const existingDeal=all('data.exists()',member(),same(fixed),`${n('rev')} === ${o('rev')} + 1`,
  oneOf(o('phase'),['request','offer','lockA','lockB']),party.map(side=>`${link(n(side))}.val() === $id`),
  any(closeDeal,all(`now <= ${o('at')} + ${TRADE_TTL}`,normal,any(negotiate,finishDeal))));
const deals={
  '.read':all(google,member()),
  '.write':all(google,idCheck('$id'),any('newData.exists()',all(member(),oneOf(o('phase'),['done','void'])))),
  '.validate':all(has(reqDealFields),`${n('at')} === now`,`${n('a')} !== ${n('b')}`,
    party.map(side=>`${n(side)}.matches(/^[0-9A-Za-z_-]{1,128}$/)`),
    amounts.map(f=>optInteger('newData',f,0,1000000,optDealAmounts)),any(startDeal,existingDeal)),
  ...only(dealFields)
};
const proposedDeal=dealAt(batch(2),'newData.val()');
const closedDeal=dealAt(batch(2),'data.val()');
const links={
  '.read':owns,
  '.write':all(google,any(
    all('!data.exists()','newData.isString()',idCheck('newData.val()'),`${val(proposedDeal,'a')} === auth.uid`,
      `!${dealAt('root','newData.val()')}.exists()`,`${val(proposedDeal,'phase')} === 'request'`,
      any(party.map(s=>`${val(proposedDeal,s)} === $u`))),
    all('data.exists()','!newData.exists()',member(closedDeal),oneOf(val(closedDeal,'phase'),['done','void']))
  ))
};
const nameIndex={
  '.write':all(google,any(
    all(`(!data.exists() || data.val() === auth.uid)`,`newData.val() === auth.uid`,`${val(char(uid,batch(2)),'name')}.toLowerCase() === $name`),
    all(`data.val() === auth.uid`,`!newData.exists()`,`${val(char(uid,batch(2)),'name')}.toLowerCase() !== $name`)
  ))
};
const rules={
  '.read':false,'.write':false,
  names:{$name:nameIndex},
  characters:{$u:profile},
  zones:{$z:{live:{'.read':inMap,$u:{$sid:presence}},mobs:{'.read':inMap,$mob:monster},
    chat:{'.read':inMap,'.indexOn':['t'],$u:publicMessage},
    inbox:{$to:{'.read':all(inMap,'auth.uid === $to'),'.indexOn':['t'],$u:whisper}}}},
  deals:{$id:deals},links:{$u:links}
};
export const json=JSON.stringify({rules},null,2)+'\n';
if(process.argv[1]?.endsWith('rules.mjs'))writeFileSync(new URL('../database.rules.json',import.meta.url),json);
