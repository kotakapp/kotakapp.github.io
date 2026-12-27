'use strict';

const $ = id => document.getElementById(id);
const EMOJI = ['👍','❤️','😂','🔥','😮','😢'];
const ICN={phone:'<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',photo:'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M21 16l-5-5-8 8"/>',video:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10l5-3v10l-5-3"/>',ban:'<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',pin:'<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',fwd:'<path d="M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v2"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>',timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'};
const icn=n=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICN[n]}</svg>`;
const cfg = window.KOTAK_CONFIG || {};
const client = window.supabase?.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
let me = null, chats = [], current = null, replyTo = null, target = null, channel = null;
let authMode = 'login';
let reactions = [], msgMap = new Map(), reactWarned = false;
let hiddenIds = new Set(), editing = null;
const stBg = b => stBgs.includes(b) ? b : stBgs[0];
const safeAv = u => /^https:\/\/[^\s'"()\\<>]+$/.test(String(u||'')) ? String(u) : '';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = value => (String(value || '?').trim()[0] || '?').toUpperCase();
const avCls = v => 'c'+([...String(v||'?')].reduce((a,c)=>a+c.charCodeAt(0),0)%6);
const avatar = (name,dot=false,url='',own=false,uid='') => (url=safeAv(url))?`<div class="avatar photo${own?' owner'+pinkCls(own):''}${stCls(uid)}"${stAttr(uid)} style="background-image:url('${esc(url)}')">${dot?'<span class="dot"></span>':''}</div>`:`<div class="avatar ${avCls(name)}${own?' owner'+pinkCls(own):''}${stCls(uid)}"${stAttr(uid)}>${esc(initials(name))}${dot?'<span class="dot"></span>':''}</div>`;
const setAv = (id,name,extra='',url='',own=false) => { const el=$(id); url=safeAv(url); el.className=('avatar '+extra+(own?' owner'+pinkCls(own)+' ':' ')+' '+(url?'photo':avCls(name))).replace(/\s+/g,' ').trim(); el.style.backgroundImage=url?`url("${url}")`:''; el.textContent=url?'':initials(name); };

/* ---- v24: чужие истории: кружок у аватарки и просмотр ---- */
let storiesBy={}; const seenKey='kt_seen_stories';
const seenSet=()=>{ try{ return new Set(JSON.parse(localStorage.getItem(seenKey)||'[]')); }catch(e){ return new Set(); } };
function markSeen(id){ try{ const s=seenSet(); if(s.has(id)) return; s.add(id); localStorage.setItem(seenKey,JSON.stringify([...s].slice(-300))); }catch(e){} }
function stCls(uid){ const l=uid&&storiesBy[uid]; if(!l?.length) return ''; const sn=seenSet(); return l.every(x=>sn.has(x.id))?' st-seen':' st-new'; }
const stAttr = uid => (uid&&storiesBy[uid]?.length)?` data-su="${esc(uid)}"`:'';
let lastStories=0;
async function loadStoriesMap(){
  if(!me||!client||Date.now()-lastStories<20000) return; lastStories=Date.now();
  const {data,error}=await client.from('stories').select('*').gt('created_at',new Date(Date.now()-864e5).toISOString()).order('created_at',{ascending:true});
  if(error){ storiesBy={}; return; }
  const m={}; (data||[]).forEach(x=>{ (m[x.user_id]=m[x.user_id]||[]).push(x); });
  const same=JSON.stringify(Object.keys(m).map(k=>[k,m[k].map(x=>x.id)]))===JSON.stringify(Object.keys(storiesBy).map(k=>[k,storiesBy[k].map(x=>x.id)]));
  storiesBy=m; if(!same){ renderChats(); }
}
function storyNameOf(uid){
  if(uid===me.id) return me.display_name||me.username;
  const c=chats.find(x=>x.otherId===uid); if(c) return c.title;
  for(const ch of chats){ const p=(ch.participants||[]).find(x=>x.user_id===uid)?.profiles; if(p) return p.display_name||p.username; }
  return 'Пользователь';
}
document.addEventListener('click',e=>{
  const a=e.target.closest?.('.avatar[data-su]'); if(!a||!me) return;
  const uid=a.dataset.su, list=storiesBy[uid]; if(!list?.length) return;
  e.preventDefault(); e.stopPropagation();
  const sn=seenSet(); let i=list.findIndex(x=>!sn.has(x.id)); if(i<0) i=0;
  openStory(list,i,{name:storyNameOf(uid),own:uid===me.id});
},true);
setInterval(()=>{ if(!document.hidden) loadStoriesMap().catch(()=>{}); },60000);

/* ---- v20: значок создателя (owner) ---- */
const isOwner = u => String(u||'').toLowerCase()==='owner';
const HEART_SVG='<svg class="hrt" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.4 5 6.6 5c2 0 3.6 1.1 5.4 3.2C13.8 6.1 15.4 5 17.4 5c3.2 0 5.1 3 3.9 6.3-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
const vipOf = u => { u=String(u||'').toLowerCase(); return u==='owner'?'owner':u==='anpyy'?'pink':''; };
const pinkCls = v => v==='pink'?' pink':'';
const VB_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path class="vb-bg" d="M12 1.500l2.600 1.900 3.200-.1 1 3.100 2.600 1.900-1 3.100 1 3.100-2.600 1.900-1 3.100-3.200-.1L12 22.500l-2.600-1.900-3.200.1-1-3.100-2.600-1.900 1-3.100-1-3.100 2.600-1.900 1-3.100 3.200.1z"/><path class="vb-ck" d="M7.800 12.200l3 3 5.500-6"/></svg>';
const vbadge = (u,cls='') => { const v=vipOf(u); return v?`<span class="vbadge ${cls}${pinkCls(v)}" data-v="${v}" role="button" tabindex="0" aria-label="${v==='pink'?'Особый аккаунт':'Создатель SPHERA'}">${VB_SVG}</span>`:''; };
const nameHtml = (name,u,cls='') => esc(name)+vbadge(u,cls);
function showPinkInfo(){
  document.getElementById('own-sheet')?.remove();
  const d=document.createElement('div'); d.id='own-sheet'; d.className='own-ov';
  d.innerHTML=`<div class="own-card pink" role="dialog" aria-modal="true"><div class="own-ic pink">${VB_SVG}</div><h3>Настенька ${HEART_SVG}</h3><p>Особый аккаунт SPHERA. Здесь она просто отдыхает — не обижать!</p><button class="own-x" data-o="x">Закрыть</button></div>`;
  d.onclick=e=>{ if(e.target===d||e.target.closest('[data-o]')) d.remove(); };
  document.body.appendChild(d);
}
function showOwnerInfo(v){
  if(v==='pink') return showPinkInfo();
  document.getElementById('own-sheet')?.remove();
  const mine=me&&isOwner(me.username);
  const d=document.createElement('div'); d.id='own-sheet'; d.className='own-ov';
  d.innerHTML=`<div class="own-card" role="dialog" aria-modal="true"><div class="own-ic">${VB_SVG}</div><h3>Создатель SPHERA</h3><p>Это официальный аккаунт автора и владельца приложения. Галочка подтверждает, что вы общаетесь с настоящим создателем SPHERA.</p><p class="muted small">Идеи, ошибки и вопросы можно писать прямо сюда.</p>${mine?'':'<button type="button" class="own-btn pri" data-o="chat">Написать создателю</button>'}<button type="button" class="own-btn" data-o="close">Закрыть</button></div>`;
  d.onclick=e=>{ const a=e.target.closest('[data-o]'); if(a?.dataset.o==='chat'){ d.remove(); chatWithOwner(); } else if(a||e.target===d) d.remove(); };
  document.body.appendChild(d);
}
document.addEventListener('click',e=>{ const vb=e.target.closest('.vbadge'); if(vb&&!vb.closest('.own-card')){ e.preventDefault(); e.stopPropagation(); showOwnerInfo(vb.dataset.v); } },true);
document.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target.closest?.('.vbadge')){ e.preventDefault(); showOwnerInfo(e.target.closest('.vbadge').dataset.v); } if(e.key==='Escape') document.getElementById('own-sheet')?.remove(); });
const time = value => new Date(value).toLocaleTimeString(LC, {hour:'2-digit', minute:'2-digit'});
function toast(message) { const el=$('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(window.toastTimer); window.toastTimer=setTimeout(()=>el.classList.remove('show'),7000); }
window.addEventListener('unhandledrejection',e=>toast('Ошибка: '+(e.reason?.message||e.reason)));
window.addEventListener('error',e=>toast('Ошибка: '+e.message));
function usernameEmail(username) { return `${username.toLowerCase()}@users.kotakapp.invalid`; }
function validUsername(value) { return /^[a-z0-9_]{3,24}$/.test(value); }
function setAuthMode(mode) {
  authMode=mode;
  const reg=mode==='register';
  $('auth-seg').dataset.mode=mode;
  $('auth-seg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.mode===mode)));
  $('auth-title').textContent=reg?'Создать аккаунт':'С возвращением';
  $('af-name').hidden=!reg; $('af-pass2').hidden=!reg; $('auth-strength').hidden=!reg;
  $('auth-name').required=reg; $('auth-password2').required=reg; $('auth-password2').value='';
  $('auth-submit').textContent=reg?'Создать аккаунт':'Войти';
  $('auth-password').autocomplete=reg?'new-password':'current-password';
  $('auth-error').textContent='';
  paintPass();
}
function passChecks(p){
  return {len:p.length>=8, mix:/\p{L}/u.test(p)&&/\d/.test(p), extra:/\p{Lu}|[^\p{L}\d]/u.test(p)};
}
function paintPass(){
  const p=$('auth-password').value, p2=$('auth-password2').value, c=passChecks(p);
  const score=p?[c.len,c.mix,c.extra,p.length>=12].filter(Boolean).length:0;
  const level=!p?0:(!c.len||!c.mix)?Math.min(score,1)||1:score;
  $('auth-strength').dataset.score=String(level);
  $('as-label').textContent=!p?'Надёжность пароля':level<=1?'Надёжность: слабая':level<4?'Надёжность: средняя':'Надёжность: высокая';
  for(const k of ['len','mix','extra']) $('as-'+k).classList.toggle('ok',c[k]);
  const m=$('as-match'); m.textContent=!p2?'':p===p2?'Пароли совпадают':'Пароли не совпадают'; m.classList.toggle('ok',!!p2&&p===p2);
}
function getAuthLock() {
  try {
    const lock = Number(localStorage.getItem('sphera_auth_lock') || 0);
    const now = Date.now();
    if (lock > now) return Math.ceil((lock - now) / 1000);
  } catch(e) {}
  return 0;
}
function setAuthLock(seconds) {
  try {
    localStorage.setItem('sphera_auth_lock', String(Date.now() + seconds * 1000));
  } catch(e) {}
}
async function authSubmit(event) {
  event.preventDefault();
  if(!client) return $('auth-error').textContent='Не удалось загрузить Supabase. Проверь подключение к интернету.';
  const locked = getAuthLock();
  if (locked > 0) {
    $('auth-error').textContent=`Слишком много попыток входа. Подождите ${locked} сек.`;
    return;
  }
  const username=$('auth-username').value.trim().toLowerCase();
  const password=$('auth-password').value;
  if(!validUsername(username)) return $('auth-error').textContent='Username: 3–24 символа, только a-z, 0-9 и _.';
  if(password.length<8 || password.length>72) return $('auth-error').textContent='Пароль должен быть от 8 до 72 символов.';
  const name=$('auth-name').value.trim();
  if(authMode==='register'){
    const c=passChecks(password);
    if(!name) return $('auth-error').textContent='Напиши своё имя.';
    if(!c.mix) return $('auth-error').textContent='Добавь в пароль буквы и цифры.';
    if(password!==$('auth-password2').value) return $('auth-error').textContent='Пароли не совпадают.';
  }
  $('auth-submit').disabled=true; $('auth-error').textContent='';
  try {
    if(authMode==='register') {
      const {data,error}=await client.auth.signUp({email:usernameEmail(username),password,options:{data:{username,name}}});
      if(error) throw error;
      if(!data.session) {
        $('auth-error').textContent='Аккаунт создан. Если включено подтверждение email, отключи Confirm email в Supabase и попробуй снова.';
        return;
      }
      // если профиль уже создан базой, записываем в него имя
      const named=await client.from('profiles').update({display_name:name}).eq('id',data.user.id);
      if(named.error) console.warn('display_name',named.error);
    } else {
      const {error}=await client.auth.signInWithPassword({email:usernameEmail(username),password});
      if(error) throw error;
    }
    localStorage.setItem('sphera_auth_fails', '0');
    await loadSession();
    $('auth-form').reset(); setAuthMode('login');
  } catch(error) {
    let fails = Number(localStorage.getItem('sphera_auth_fails') || 0) + 1;
    localStorage.setItem('sphera_auth_fails', String(fails));
    if (fails >= 3) {
      setAuthLock(30);
      localStorage.setItem('sphera_auth_fails', '0');
      $('auth-error').textContent='Много неверных попыток. Вход заблокирован на 30 секунд.';
    } else {
      const known={'User already registered':'Этот юзернейм уже занят.','Invalid login credentials':'Неверный юзернейм или пароль.'};
      $('auth-error').textContent=known[error.message] || error.message || 'Не удалось выполнить вход.';
    }
  }
  finally { $('auth-submit').disabled=false; }
}
async function loadSession() {
  const {data:{session}}=await client.auth.getSession();
  if(!session) { me=null; $('app').hidden=true; $('auth-wrap').hidden=false; accAuthRender(); return; }
  const {data:userData}=await client.auth.getUser();
  const user=userData.user;
  let {data:profile,error}=await client.from('profiles').select('*').eq('id',user.id).maybeSingle();
  if(error) throw error;
  if(!profile) {
    const username=user.user_metadata?.username || user.email?.split('@')[0];
    const result=await client.from('profiles').upsert({id:user.id,username,display_name:user.user_metadata?.name||username},{onConflict:'id'}).select().single();
    if(result.error) throw result.error;
    profile=result.data;
  }
  if(profile.banned){ await client.auth.signOut(); alert('Аккаунт заблокирован администратором'); return location.reload(); }
  me={...profile,id:user.id}; nativeSess(); accRemember().catch(()=>{}); flushOutbox();
  if(LANGS[profile.lang]&&profile.lang!==LANG){ setPref('lang',profile.lang); return location.reload(); }
  await pullSettings();
  if(!profile.lang&&LANG!=='ru') client.from('profiles').update({lang:LANG}).eq('id',user.id).then(()=>{},()=>{});
  $('auth-wrap').hidden=true; $('app').hidden=false;
  paintMe();
  await loadHidden();
  await loadNicks().catch(()=>{});
  await loadChats();
  ownerNotes().catch(()=>{});
  markDelivered();
  startRealtime();
  startPresence();
  startCalls();
  cleanupMedia();
  checkAdmin();
  startUpdateListener();
}

/* 0.64.11: баннер обновления — только в APK, версии лежат в таблице app_release */
let updateCh=null, updateLater='';
const APK_PAGE='https://sphera-messenger.github.io/#android';
function startUpdateListener(){
  if(updateCh) return;
  updateCh=client.channel('sphera-updates')
    .on('broadcast',{event:'update'},()=>{ updateLater=''; checkUpdate(); })
    .subscribe();
}
function verLess(a,b){
  const x=String(a).split('.').map(Number), y=String(b).split('.').map(Number);
  for(let i=0;i<3;i++){ const d=(x[i]||0)-(y[i]||0); if(d) return d<0; }
  return false;
}
async function checkUpdate(){
  if(!IS_NATIVE||!client) return;
  let r=null;
  try{
    const {data,error}=await client.from('app_release').select('latest,min_required').eq('id',1).maybeSingle();
    if(!error&&data){ r=data; localStorage.setItem('sphera_rel',JSON.stringify(data)); }
  }catch(e){}
  if(!r){ try{ r=JSON.parse(localStorage.getItem('sphera_rel')||'null'); }catch(e){} }
  if(!r) return;
  const force=verLess(APP_VERSION,r.min_required);
  if(force||(verLess(APP_VERSION,r.latest)&&updateLater!==r.latest)) showUpdateModal(r.latest,force);
  else $('update-modal')?.remove();
}
/* 0.64.16: пункт «Обновление» в настройках */
const APK_FILE='https://github.com/sphera-messenger/sphera-messenger.github.io/releases/latest/download/SPHERA-release.apk';
function updPage(){
  return `<div class="card2 upd"><b>Версия ${APP_VERSION}</b><p class="muted" id="upd-text">${IS_NATIVE?'Проверяю обновление…':'Веб-версия обновляется сама.'}</p><div id="upd-act"></div></div>`;
}
async function updCheck(){
  if(!IS_NATIVE) return;
  let latest=null;
  const take=v=>{ if(v&&(!latest||verLess(latest,v))) latest=v; };
  await Promise.all([
    fetch('https://api.github.com/repos/sphera-messenger/sphera-messenger.github.io/releases/latest',{cache:'no-store'})
      .then(r=>r.ok?r.json():null).then(rel=>take((String(rel?.name||'').match(/\d+\.\d+\.\d+/)||[])[0])).catch(()=>{}),
    (async()=>{ try{ const {data}=await client.from('app_release').select('latest').eq('id',1).maybeSingle(); take(data?.latest); }catch(e){} })()
  ]);
  const t=$('upd-text'), a=$('upd-act'); if(!t||!a) return;
  if(!latest){ t.textContent='Не удалось проверить. Проверь интернет и открой этот пункт ещё раз.'; a.innerHTML=''; return; }
  if(verLess(APP_VERSION,latest)){
    t.textContent='Доступна новая версия '+latest;
    a.innerHTML=`<a class="primary upd-btn" href="${APK_FILE}" target="_blank" rel="noopener">Обновить</a>`;
  } else { t.textContent='Обновление не требуется. У вас актуальная версия.'; a.innerHTML=''; }
}
async function adminBroadcastUpdate(){
  if(!confirm('Объявить версию '+APP_VERSION+' всем пользователям APK?\n\nСначала убедись, что APK этой версии уже можно скачать на сайте.')) return;
  const force=confirm('Сделать обновление ОБЯЗАТЕЛЬНЫМ?\n\nОК — версии ниже '+APP_VERSION+' будут заблокированы.\nОтмена — обычный баннер с кнопкой «Позже».');
  const upd={latest:APP_VERSION,updated_at:new Date().toISOString()};
  if(force) upd.min_required=APP_VERSION;
  try{
    const {data,error}=await client.from('app_release').update(upd).eq('id',1).select();
    if(error) throw error;
    if(!data?.length) throw new Error('нет прав администратора');
    // открытые приложения узнают сразу; поле apk нужно версиям до 0.64.11
    updateCh?.send({type:'broadcast',event:'update',payload:{version:APP_VERSION,apk:APK_PAGE}}).catch(()=>{});
    toast('Версия '+APP_VERSION+' объявлена');
  }catch(e){ toast('Ошибка: '+(e.message||e)); }
}
function showUpdateModal(version,force){
  $('update-modal')?.remove();
  const m=document.createElement('div');
  m.id='update-modal'; m.className=force?'upd force':'upd';
  if(force){ m.style.zIndex='2147483000'; document.activeElement?.blur(); }
  const title=force?'Нужно обновить приложение':'Вышла новая версия';
  const text=force?'Эта версия больше не работает. Скачайте новую и установите поверх старой.':'Скачайте её и установите поверх старой.';
  m.innerHTML=`<div class="upd-brand">SPHERA</div><div class="upd-box" role="dialog" aria-modal="true"><h3>${title}</h3><p>${text}</p><div class="upd-ver"><span>Новая версия</span><span>${esc(version)}</span></div><a class="upd-btn" href="${APK_PAGE}" target="_blank" rel="noopener">Скачать обновление</a>${force?'':'<button class="upd-later" type="button">Позже</button>'}</div>`;
  m.querySelector('.upd-later')?.addEventListener('click',()=>{ updateLater=version; m.remove(); });
  document.body.appendChild(m);
}

async function loadHidden(){
  const {data,error}=await client.from('message_hides').select('message_id').eq('user_id',me.id);
  if(error){ console.warn('message_hides',error); return; }
  hiddenIds=new Set((data||[]).map(r=>r.message_id));
}
let rt=null;
function startRealtime(){
  if(rt) return;
  rt=client.channel('inbox').on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},payload=>{
    const m=payload.new;
    if(current && m.conversation_id===current.id){ appendMessage(m); if(m.sender_id!==me.id && document.visibilityState==='visible') markRead(current.id); }
    if(m.sender_id!==me.id){ markDelivered(); notifyIncoming(m); }
    clearTimeout(window.rtTimer); window.rtTimer=setTimeout(()=>loadChats().catch(()=>{}),300);
  }).on('postgres_changes',{event:'UPDATE',schema:'public',table:'conversation_members'},payload=>{
    const r=payload.new; const chat=chats.find(c=>c.id===r.conversation_id); const p=chat?.participants.find(x=>x.user_id===r.user_id);
    if(!p) return; p.last_read_at=r.last_read_at; p.last_delivered_at=r.last_delivered_at;
    if(current && current.id===chat.id) updateTicks(); renderChats();
  }).on('postgres_changes',{event:'UPDATE',schema:'public',table:'messages'},payload=>{
    const m=payload.new; if(current && m.conversation_id===current.id) refreshMessage(m);
    clearTimeout(window.rtTimer); window.rtTimer=setTimeout(()=>loadChats().catch(()=>{}),300);
  }).on('postgres_changes',{event:'*',schema:'public',table:'reactions'},()=>{
    clearTimeout(window.rxTimer); window.rxTimer=setTimeout(()=>{ if(current) loadReactions().catch(()=>{}); },250);
  }).subscribe((status,err)=>{ if(status==='CHANNEL_ERROR'||status==='TIMED_OUT') toast('Реальное время: '+(err?.message||status)); });
}
async function stopRealtime(){ if(rt){ await client.removeChannel(rt); rt=null; } }

let pres=null, online=new Set(), typingMap={}, typingKind={}, typingSent=false, typingTimer=null;
const isTyping=c=>c.type==='direct'&&c.otherId&&typingMap[c.otherId]===c.id;
function startPresence(){
  if(pres||!me) return;
  pres=client.channel('presence-online',{config:{presence:{key:me.id}}});
  pres._raw=pres.track.bind(pres); pres.track=p=>me.privacy_status==='nobody'?Promise.resolve('ok'):pres._raw(p);
  pres.on('presence',{event:'sync'},()=>{
    const st=pres.presenceState(); const prevOn=online; online=new Set(); typingMap={}; typingKind={};
    for(const [uid,metas] of Object.entries(st)){ online.add(uid); const tm=metas.filter(x=>x.typing_in).pop(); if(tm){ typingMap[uid]=tm.typing_in; typingKind[uid]=tm.typing_k||'text'; } }
    if(isAdm) logPresence(prevOn);
    renderChats(); updateRoomStatus();
  }).subscribe(async status=>{ if(status==='SUBSCRIBED') await pres.track({typing_in:null}); });
}
async function stopPresence(){ if(pres){ await client.removeChannel(pres); pres=null; online=new Set(); typingMap={}; typingSent=false; } }
function updateRoomStatus(){
  if(!current) return; const c=currentChat(); if(!c) return;
  let text, live=false;
  if(c.type==='group') text='Группа · '+((c.participants||[]).length||'')+' уч.';
  else if(isTyping(c)){ text=typWord(c); live=true; }
  else if(online.has(c.otherId)){ text='в сети'; live=true; }
  else text='не в сети';
  if(c.type==='direct'&&!isTyping(c)){ const s=stOf(c.otherId); if(s) text+=' · '+s; } $('room-sub').textContent=text; $('room-sub').classList.toggle('live',live); $('room-sub').classList.toggle('dots',live&&isTyping(c));
  $('card-status').textContent=text; $('card-status').classList.toggle('live',live);
}
const typWord=c=>({voice:'записывает голосовое',video:'записывает кружок'})[typingKind[c.otherId]]||'печатает';
function noteRecTyping(k){ if(!pres||!current||me.privacy_status==='nobody') return; typingSent=true; clearTimeout(typingTimer); pres.track({typing_in:current.id,typing_k:k}); }
function stopTyping(){ clearTimeout(typingTimer); if(typingSent&&pres){ typingSent=false; pres.track({typing_in:null}); } }
function noteTyping(){
  if(!pres||!current) return;
  if($('text').value.trim()===''){ stopTyping(); return; }
  if(!typingSent){ typingSent=true; pres.track({typing_in:current.id,typing_k:'text'}); }
  clearTimeout(typingTimer); typingTimer=setTimeout(stopTyping,3000);
}
document.addEventListener('visibilitychange',()=>{
  if(me&&pres){ if(document.visibilityState==='visible') pres.track({typing_in:null}); else { stopTyping(); pres.untrack(); } }
  if(document.visibilityState!=='visible'||!me) return;
  cleanupMedia();
  loadChats().then(()=>{ markDelivered(); if(current){ loadMessages().then(()=>markRead(current.id)).catch(()=>{}); } }).catch(()=>{});
});
async function loadChats() {
  { const cl=$('chat-list'); if(cl&&!cl.children.length) cl.innerHTML='<li class="skc"></li>'.repeat(6).replace(/<li class="skc"><\/li>/g,'<li class="skc"><i></i><b></b><u></u></li>'); }
  let {data:members,error}=await client.from('conversation_members').select('conversation_id, pinned_at, archived_at, cleared_at, conversations(id,type,title,created_at,pinned_message_id,ttl_seconds,secure)').eq('user_id',me.id);
  if(error&&/pinned_at|archived_at|cleared_at|pinned_message_id|ttl_seconds|secure/.test(error.message||'')) ({data:members,error}=await client.from('conversation_members').select('conversation_id, conversations(id,type,title,created_at)').eq('user_id',me.id));
  if(error) throw error;
  const ids=(members||[]).map(x=>x.conversation_id);
  if(!ids.length) { chats=[]; renderChats(); return; }
  const {data:allMembers,error:memberError}=await client.from('conversation_members').select('conversation_id,user_id,last_read_at,last_delivered_at,profiles(username,display_name,avatar_url,bio)').in('conversation_id',ids);
  if(memberError) throw memberError;
  let lm=[],msgError=null,sumMap=null; { const sr=await client.rpc('chat_summaries'); if(!sr.error&&Array.isArray(sr.data)) sumMap=new Map(sr.data.map(x=>[x.conversation_id,x])); else ({data:lm,error:msgError}=await client.from('messages').select('id,conversation_id,sender_id,content,created_at,message_type,deleted_at').in('conversation_id',ids).order('created_at',{ascending:false})); }
  if(msgError) throw msgError;
  const lastMessages=(lm||[]).filter(m=>!hiddenIds.has(m.id));
  chats=(members||[]).filter(row=>row.conversations).map(row=>{
    const c=row.conversations; const participants=(allMembers||[]).filter(x=>x.conversation_id===c.id);
    const other=participants.find(x=>x.user_id!==me.id)?.profiles;
    const oid=participants.find(x=>x.user_id!==me.id)?.user_id; const title=c.type==='group'?(c.title||'Группа'):(nicks.get(oid)||other?.display_name||other?.username||'Новый чат');
    const clT=row.cleared_at?new Date(row.cleared_at).getTime():0;
    const sm=sumMap?sumMap.get(c.id):null; const cm=sumMap?(sm?[sm]:[]):(lastMessages||[]).filter(m=>m.conversation_id===c.id&&(!clT||new Date(m.created_at).getTime()>clT));
    const lastM=cm[0]||null, arT=row.archived_at?new Date(row.archived_at).getTime():0;
    return {ttl:c.ttl_seconds||0,secure:!!c.secure,pinned_at:row.pinned_at||null,cleared_at:row.cleared_at||null,pinnedMsgId:c.pinned_message_id||null,gone:!!clT&&!lastM,archived:!!arT&&!(lastM&&new Date(lastM.created_at).getTime()>arT),id:c.id,type:c.type,title,otherId:participants.find(x=>x.user_id!==me.id)?.user_id,otherUsername:other?.username,otherAvatar:other?.avatar_url||'',participants,incoming:sumMap?[]:cm.filter(m=>m.sender_id!==me.id).map(m=>m.created_at),unreadN:sumMap?(sm?Number(sm.unread)||0:0):undefined,unreadRef:participants.find(x=>x.user_id===me.id)?.last_read_at||null,last:lastM};
  }).sort((a,b)=>(a.pinned_at?1:0)!==(b.pinned_at?1:0)?(b.pinned_at?1:0)-(a.pinned_at?1:0):new Date(b.last?.created_at||0)-new Date(a.last?.created_at||0));
  renderChats(); loadStoriesMap().catch(()=>{}); if(current){ secRoom=!!currentChat()?.secure; applySecure(); updateFlagChip(); } purgeExpired();
}
function unreadOf(c){
  const mine=(c.participants||[]).find(x=>x.user_id===me.id); if(!mine?.last_read_at) return 0;
  const lr=new Date(mine.last_read_at).getTime();
  if(c.unreadN!==undefined) return lr>new Date(c.unreadRef||0).getTime()?0:c.unreadN;
  return (c.incoming||[]).filter(t=>new Date(t).getTime()>lr).length;
}
function badge(c){ const n=unreadOf(c); return n?`<span class="badge">${n>99?'99+':n}</span>`:''; }
const currentChat=()=>chats.find(c=>c.id===current?.id)||current;
const TICK1='<svg viewBox="0 0 20 16"><path d="M4 8.500l3.500 3.500L16 4"/></svg>', TICK2='<svg viewBox="0 0 22 16"><path d="M1.500 8.500L5 12l8-8.500M9 11.500l1 .8L19 4"/></svg>';
const tickSvg=s=>s==='sent'?TICK1:TICK2;
const tickState=createdAt=>tickFor(currentChat(),createdAt);
function tickFor(chat,createdAt){
  const others=(chat?.participants||[]).filter(x=>x.user_id!==me.id);
  if(!others.length) return 'sent';
  const t=new Date(createdAt).getTime();
  if(others.every(x=>x.last_read_at&&new Date(x.last_read_at).getTime()>=t)) return 'read';
  if(others.every(x=>x.last_delivered_at&&new Date(x.last_delivered_at).getTime()>=t)) return 'delivered';
  return 'sent';
}
const TICKP='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
function paintTick(el,createdAt){ if(!el) return; if(el.closest('.m')?.classList.contains('failed')){ el.className='tick fail'; el.innerHTML=TICKF; return; } if((el.closest('.m')?.dataset.id||'').startsWith('tmp-')){ el.className='tick pend'; el.innerHTML=TICKP; return; } const s=tickState(createdAt); el.className='tick '+s; el.innerHTML=tickSvg(s); }
function updateTicks(){ document.querySelectorAll('#msgs .m.me').forEach(d=>paintTick(d.querySelector('.tick'),d.dataset.t)); }
async function markRead(id){
  if(!id||!me) return;
  try{
    const {error}=await client.rpc('mark_conversation_read',{conv:id}); if(error) throw error;
    try{ window.KotakNative?.cancelConv?.(id); }catch(_){}
    { const t=Date.now(); window._rdp=window._rdp||{}; if(!window._rdp[id]||t-window._rdp[id]>4000){ window._rdp[id]=t; pushCall('read',{conv:id}); } }
    const p=chats.find(c=>c.id===id)?.participants.find(x=>x.user_id===me.id);
    if(p){ p.last_read_at=new Date().toISOString(); p.last_delivered_at=p.last_read_at; renderChats(); }
  }catch(e){ console.warn('mark read',e); }
}
let lastDel=0;
function markDelivered(){
  if(!me||Date.now()-lastDel<2000) return; lastDel=Date.now();
  client.rpc('mark_delivered').then(({error})=>{ if(error) console.warn('mark delivered',error); });
}
let chatFilter='all';
/* ---- v0.48: папки чатов (перетаскивание, свои папки), архив под папками ---- */
const BUILTIN={all:'Все',direct:'Личные',group:'Группы',unread:'Непрочитанные'};
const getFolders=()=>{ try{ const a=JSON.parse(pref('folders','')); if(Array.isArray(a)&&a.length) return a; }catch(e){} return Object.keys(BUILTIN).map(id=>({id,name:BUILTIN[id]})); };
const saveFolders=a=>setPref('folders',JSON.stringify(a));
let chipEdit=false, chipSig='';
function renderChips(force){ const el=$('chips'); if(!el) return;
  if(chatFilter==='archive'){ if(chipSig!=='arch'||force){ chipSig='arch'; el.className='chips arch'; el.innerHTML='<button type="button" class="cback" data-back="1">‹ Назад</button><b class="ctitle">Архив чатов</b>'; } return; }
  const fs=getFolders(); if(!fs.some(f=>f.id===chatFilter)) chatFilter=fs[0].id;
  const sig=JSON.stringify(fs)+'|'+chatFilter+'|'+chipEdit; if(sig===chipSig&&!force) return; chipSig=sig; el.className='chips'+(chipEdit?' edit':'');
  el.innerHTML=fs.map(f=>`<button type="button" data-f="${esc(f.id)}" class="${f.id===chatFilter?'on':''}">${esc(f.name)}${f.id==='all'?'<i id="cnt" hidden></i>':''}${chipEdit?`<span class="x" data-del="${esc(f.id)}">×</span>`:''}</button>`).join('')+(chipEdit?'<button type="button" class="cdone" data-done="1">Готово</button>':'<button type="button" class="cadd" data-add="1" aria-label="Новая папка">+</button>'); }
function chatMatch(c){ if(isHid(c.id)) return false; const f=chatFilter; if(f==='all'||f==='archive') return true; if(f==='unread') return unreadOf(c)>0; if(f==='direct'||f==='group') return c.type===f; const fo=getFolders().find(x=>x.id===f); return !!fo&&(fo.ids||[]).includes(c.id); }
function delFolder(id){ saveFolders(getFolders().filter(f=>f.id!==id)); chipSig=''; renderChats(); }
function openFolderSheet(f){ document.getElementById('fsh')?.remove();
  const fs=getFolders(), hid=Object.keys(BUILTIN).filter(id=>!fs.some(x=>x.id===id)), sel=new Set(f?.ids||[]), list=chats.filter(c=>!c.gone);
  const d=document.createElement('div'); d.id='fsh'; d.className='fsheet';
  d.innerHTML=`<div class="fs-body"><h3>${f?'Папка':'Новая папка'}</h3><input id="fs-name" maxlength="20" placeholder="Название папки" value="${esc(f?.name||'')}">${(!f&&hid.length)?`<div class="fs-hid">${hid.map(id=>`<button type="button" data-ret="${id}">Вернуть «${BUILTIN[id]}»</button>`).join('')}</div>`:''}<small>Чаты в папке</small><div class="fs-list">${list.map(c=>`<label class="fs-it"><input type="checkbox" data-cid="${esc(c.id)}" ${sel.has(c.id)?'checked':''}>${avatar(c.title,false,c.type==='direct'?c.otherAvatar:'')}<span>${esc(c.title)}</span></label>`).join('')||'<p class="muted" style="padding:10px">Чатов пока нет</p>'}</div><div class="fs-btns">${f?'<button type="button" class="fs-del" data-fs="del">Удалить</button>':''}<button type="button" data-fs="cancel">Отмена</button><button type="button" class="fs-ok" data-fs="save">Сохранить</button></div></div>`;
  d.onclick=e=>{ if(e.target===d) return d.remove();
    const r=e.target.closest('[data-ret]'); if(r){ const a=getFolders(); a.push({id:r.dataset.ret,name:BUILTIN[r.dataset.ret]}); saveFolders(a); chipSig=''; d.remove(); return renderChats(); }
    const k=e.target.closest('[data-fs]')?.dataset.fs; if(!k) return;
    if(k==='cancel') return d.remove();
    if(k==='del'){ d.remove(); return delFolder(f.id); }
    const name=$('fs-name').value.trim(); if(!name) return toast('Введите название папки');
    const ids=[...d.querySelectorAll('[data-cid]:checked')].map(x=>x.dataset.cid), a=getFolders();
    if(f){ const x=a.find(y=>y.id===f.id); if(x){ x.name=name; x.ids=ids; } saveFolders(a); }
    else{ const nf={id:'f_'+Date.now().toString(36),name,ids}; a.push(nf); saveFolders(a); chatFilter=nf.id; }
    chipSig=''; d.remove(); renderChats(); };
  document.body.appendChild(d); }
const openArchPull=on=>$('arch-pull')?.classList.toggle('open',!!on);
let rcRaf=0;
function renderChats(){ try{ updateBadge(); }catch(_){} if(rcRaf) return; rcRaf=requestAnimationFrame(()=>{ rcRaf=0; renderChatsNow(); }); }
function renderChatsNow() {
  const total=chats.reduce((s,c)=>s+unreadOf(c),0); document.title=total?`(${total}) SPHERA`:'SPHERA';
  const q=$('q').value.trim().toLowerCase();
  const vis=chats.filter(c=>!c.gone||current?.id===c.id), act=vis.filter(c=>!c.archived), arc=vis.filter(c=>c.archived); const base=chatFilter==='archive'?arc:act;
  const _clh=base.filter(c=>c.title.toLowerCase().includes(q)&&chatMatch(c)).map(c=>{
    const n=unreadOf(c), typing=isTyping(c), mineLast=!!c.last&&c.last.sender_id===me.id&&!c.last.deleted_at;
    const dr=(!typing&&current?.id!==c.id)?getDraft(c.id):''; const prev=typing?typWord(c)+'<span class="tdots"></span>':dr?'<span class="drf">Черновик:</span> '+esc(dr.slice(0,90)):c.last?(c.last.deleted_at?icn('ban')+'Сообщение удалено':callPrev(c.last)?icn('phone')+esc(callPrev(c.last)):c.last.message_type==='voice'?icn('mic')+'Голосовое':c.last.message_type==='image'?icn('photo')+'Фото':c.last.message_type==='video'?icn('video')+'Видео':esc(c.last.content||'Вложение')):'Сообщений пока нет';
    const tk=mineLast?`<span class="tick ${tickFor(c,c.last.created_at)}">${tickSvg(tickFor(c,c.last.created_at))}</span>`:'';
    return `<li><button class="item ${current?.id===c.id?'on':''}${c.type==='direct'&&vipOf(c.otherUsername)?' owner-item'+pinkCls(vipOf(c.otherUsername)):''}" data-chat="${c.id}">${avatar(c.title,c.type==='direct'&&online.has(c.otherId),c.type==='direct'?c.otherAvatar:'',c.type==='direct'&&vipOf(c.otherUsername),c.type==='direct'?c.otherId:'')}<div class="meta"><div class="row"><span class="name">${nameHtml(c.title,c.type==='direct'?c.otherUsername:'')}</span><span class="when ${n?'new':''}">${tk}${c.last?time(c.last.created_at):''}</span></div><div class="row2"><div class="last ${typing?'typing':''}">${prev}</div>${c.pinned_at?'<i class="pinic">'+icn('pin')+'</i>':''}${badge(c)}</div></div></button></li>`;
  }).join('')||`<li class="muted" style="padding:20px">${chatFilter==='archive'?'Архив пуст. Чтобы убрать чат в архив, удерживайте его в списке.':chatFilter==='unread'?'Непрочитанных чатов нет.':chatFilter!=='all'&&chats.length?'В этом разделе чатов нет.':'Чатов пока нет. Найди друзей во вкладке «Контакты».'}</li>`;
  { const cl=$('chat-list'); if(window._clh!==_clh||!cl.children.length){ window._clh=_clh; cl.innerHTML=_clh; } }
  renderChips(); const cn=$('cnt'); if(cn){ cn.textContent=act.length; cn.hidden=!act.length; } const an=$('acnt'); if(an){ an.textContent=arc.length; an.hidden=!arc.length; } if(chatFilter==='archive') openArchPull(false);
  renderContacts();
}
let contactHits=null;
const userQuery=()=>$('user-search').value.trim().replace(/^@/,'').toLowerCase();
function renderContacts(){
  const q=userQuery(); let html;
  if(q.length>=2){
    html='<li class="sec">Результаты поиска</li>'+((contactHits||[]).map(u=>`<li><button class="item${vipOf(u.username)?' owner-item'+pinkCls(vipOf(u.username)):''}" data-user="${u.id}">${avatar(u.display_name||u.username,online.has(u.id),u.avatar_url,vipOf(u.username),u.id)}<div class="meta"><div class="name">${nameHtml(u.display_name||u.username,u.username)}</div><div class="last">@${esc(u.username)}</div></div><span class="go">Написать</span></button></li>`).join('')||'<li class="muted" style="padding:20px">Пользователи не найдены.</li>');
  } else {
    const seen=new Set();
    const cs=chats.filter(c=>c.type==='direct'&&c.otherId&&!seen.has(c.otherId)&&seen.add(c.otherId)&&(!q||(c.title+' '+(c.otherUsername||'')).toLowerCase().includes(q)));
    html='<li class="sec">Контакты</li>'+(cs.map(c=>{ const on=online.has(c.otherId); return `<li><button class="item${vipOf(c.otherUsername)?' owner-item'+pinkCls(vipOf(c.otherUsername)):''}" data-user="${c.otherId}">${avatar(c.title,on,c.otherAvatar,vipOf(c.otherUsername),c.otherId)}<div class="meta"><div class="name">${nameHtml(c.title,c.otherUsername)}</div><div class="st ${on?'on':''}"><i></i>${on?'В сети':'Не в сети'}</div></div></button></li>`; }).join('')||`<li class="muted" style="padding:20px">${q?'Среди контактов никого нет. Введи ещё символ, чтобы искать по всем пользователям.':'Контактов пока нет. Найди человека по @username и напиши ему.'}</li>`);
  }
  $('contact-list').innerHTML=html;
}
async function searchUsers() {
  const q=userQuery();
  if(q.length<2) { contactHits=null; renderContacts(); return; }
  const {data,error}=await client.from('profiles').select('id,username,display_name,avatar_url').ilike('username',`%${q}%`).neq('id',me.id).limit(20);
  if(q!==userQuery()) return;
  if(error) { toast(error.message); return; }
  contactHits=data||[]; renderContacts();
}
async function startDirectChat(userId, title) {
  try {
    const {data,error}=await client.rpc('create_direct_conversation',{target_user_id:userId});
    if(error) throw new Error('Создание чата: '+error.message);
    try { await loadChats(); } catch(e) { toast('Список чатов: '+(e.message||e)); }
    let chat=chats.find(c=>c.id===data);
    if(!chat) chat={id:data,type:'direct',title:title||'Новый чат',participants:[],last:null};
    setTab('chats');
    await openChat(chat);
  } catch(e) { toast(e.message||String(e)); }
}
async function openChat(chat) {
  cancelEdit(); rsClose(); current=chat; replyTo=null; $('reply-bar').hidden=true;
  { const tx=$('text'); tx.value=getDraft(chat.id); tx.style.height=''; syncBtns(); requestAnimationFrame(()=>{ if(tx.value){ tx.style.height='auto'; tx.style.height=Math.min(tx.scrollHeight,140)+'px'; } }); } $('room').hidden=false; $('empty').hidden=true;
  const ow=chat.type!=='group'?vipOf(chat.otherUsername):''; setAv('room-av',chat.title,'',chat.otherAvatar,ow); $('card').hidden=true; $('room-title').innerHTML=nameHtml(chat.title,ow);
  $('room-sub').textContent=chat.type==='group'?'Группа':'SPHERA'; $('app').dataset.view='room';
  updateRoomStatus(); secRoom=!!currentChat()?.secure; applySecure(); updateFlagChip();
  if(!roomPushed){ history.pushState({room:1},''); roomPushed=true; }
  pinnedId=chat.pinnedMsgId||null; renderPinBar();
  { const mp=(chat.participants||[]).find(x=>x.user_id===me.id); unreadFrom=mp?.last_read_at?new Date(mp.last_read_at).getTime():0; unrDone=!(unreadFrom&&unreadOf(chat)>0); newCnt=0; sdUpd(); }
  { const ms=$('msgs'); ms.classList.add('init'); ms.innerHTML=SKM; }
  msLimit=100; msMore=false; mcRender(chat);
  await loadMessages();
  if(current?.id!==chat.id) return;
  renderChats();
  markRead(chat.id);
  try{ const {data:pc}=await client.from('conversations').select('pinned_message_id').eq('id',chat.id).maybeSingle(); if(pc&&current?.id===chat.id){ pinnedId=pc.pinned_message_id||null; } }catch(e){} loadPins(chat); loadStatus(chat);
}
const nameOf=uid=>{ if(uid===me.id) return 'Вы'; const p=(currentChat()?.participants||[]).find(x=>x.user_id===uid)?.profiles; return p?.display_name||p?.username||'Участник'; };
const previewOf=m=>m?(m.deleted_at?'Сообщение удалено':callPrev(m)?callPrev(m):/^\[\[gif\]\]/.test(m.content||'')?'GIF':/^\[\[bud\]\]/.test(m.content||'')?'💼 Мой бюджет':/^\[\[plan\]\]/.test(m.content||'')?'📅 Совместный план':/^\[\[debt\]\]/.test(m.content||'')?'🤝 Долг / счёт':(m.message_type==='text'&&ymFind(m.content))?'♪ Яндекс Музыка':m.message_type==='voice'?'Голосовое':m.message_type==='image'?(m.content==='[[stk]]'?'Стикер':'Фото'):m.message_type==='video'?'Видео':String(m.content||'Вложение').slice(0,90)):'Сообщение';
function quoteHtml(id){ const o=msgMap.get(id); return `<div class="q" data-goto="${esc(id)}"><b>${o?esc(nameOf(o.sender_id)):'Ответ'}</b> ${esc(previewOf(o))}</div>`; }
async function fillQuote(div,id){
  if(msgMap.has(id)) return;
  const {data}=await client.from('messages').select('id,content,sender_id,message_type,conversation_id,created_at').eq('id',id).maybeSingle();
  if(!data) return; msgMap.set(id,data);
  const q=div.querySelector('.q'); if(q) q.outerHTML=quoteHtml(id);
}
const lnk=t=>esc(t).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
const PLAY_SVG='<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>', PAUSE_SVG='<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>', LOAD_SVG='<svg class="vspin" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="26 60" stroke-linecap="round"/></svg>';
const WF_N=44;
function wfOf(m){ const c=m.content||''; if(c.startsWith('~wf')){ const arr=[...c.slice(3)].map(ch=>Math.max(.12,(parseInt(ch,36)||0)/35)); if(arr.length>8) return arr; }
  let h=0; const s=String(m.id||m.media_path||'x'); for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0;
  return Array.from({length:WF_N},(_,i)=>{ h=(h*1664525+1013904223)>>>0; return Math.min(1,.2+.8*Math.abs(Math.sin(i*.5+(h%97)/9))*(.5+((h>>>8)%100)/200)); }); }
const wfHtml=arr=>arr.map(v=>`<i style="height:${Math.max(14,Math.round(v*100))}%"></i>`).join('');
function wfEncode(s){ if(!s||s.length<4) return ''; const out=[]; for(let i=0;i<WF_N;i++){ const x=Math.floor(i*s.length/WF_N), y=Math.max(x+1,Math.floor((i+1)*s.length/WF_N)); let mx=0; for(let j=x;j<y&&j<s.length;j++) mx=Math.max(mx,s[j]); out.push(mx); } const pk=Math.max(...out,.15); return '~wf'+out.map(v=>Math.round(Math.min(1,v/pk)*35).toString(36)).join(''); }
const vpl=()=>{ try{ return new Set(JSON.parse(localStorage.getItem('kotak_vpl')||'[]')); }catch(e){ return new Set(); } };
const markPlayed=id=>{ if(!id) return; try{ const s=vpl(); s.add(id); localStorage.setItem('kotak_vpl',JSON.stringify([...s].slice(-400))); }catch(e){} };
let onceOn=false;
function stampRow(row,convId,media){ const c=chats.find(x=>x.id===convId); if(c?.ttl>0) row.expires_at=new Date(Date.now()+c.ttl*1000).toISOString(); if(media&&onceOn&&['image','video','voice'].includes(row.message_type)){ row.once=true; setOnce(false,true); } return row; }
function setOnce(v,quiet){ onceOn=!!v; document.querySelectorAll('#once-btn,#rec-once').forEach(b=>b.classList.toggle('on',onceOn)); if(!quiet) toast(onceOn?'Одноразовый режим: фото, видео, кружки и голосовые исчезнут после просмотра':'Одноразовый режим выключен'); }
const ONCE_LBL=m=>m.message_type==='image'?'Фото':m.message_type==='voice'?'Голосовое':(Number(m.media_duration_ms)>0?'Кружок':'Видео');
function onceHtml(m,mine){ const l=ONCE_LBL(m);
  if(m.once_opened_at||m.media_deleted_at) return `<div class="once done">${icn('eye')}<span><b>${l}</b><small>просмотрено</small></span></div>`;
  if(mine) return `<div class="once">${icn('eye')}<span><b>${l}</b><small>одноразовое</small></span></div>`;
  return `<button type="button" class="once open" data-once="${esc(m.id)}">${icn('eye')}<span><b>${l}</b><small>Нажми, чтобы открыть · одноразовое</small></span></button>`; }
function fillMessage(div,m){
  const mine=m.sender_id===me.id;
  div.className='m '+(mine?'me':'')+(m.deleted_at?' deleted':'')+(div.dataset.g?' g':''); div.dataset.t=m.created_at; if(m.expires_at) div.dataset.exp=m.expires_at; else delete div.dataset.exp;
  if(m.deleted_at){
    div.innerHTML=`<div class="del">${icn('ban')}Сообщение удалено</div><div class="t"><span class="tm">${time(m.created_at)}</span></div>`;
    return;
  }
  const ci=callInfo(m);
  const body=ci?callHtml(ci):(m.message_type==='text'&&/^\[\[gif\]\]https:\/\//.test(m.content||''))?gifHtml(m)
    :(m.message_type==='text'&&/^\[\[bud\]\]\{/.test(m.content||''))?budHtml(m)
    :(m.message_type==='text'&&/^\[\[plan\]\]\{/.test(m.content||''))?planHtml(m)
    :(m.message_type==='text'&&/^\[\[debt\]\]\{/.test(m.content||''))?debtHtml(m)
    :(m.message_type==='text'&&igFind(m.content))?igHtml(m)
    :(m.message_type==='text'&&ymFind(m.content))?ymHtml(m)
    :(m.once&&['image','video','voice'].includes(m.message_type))?onceHtml(m,mine)
    :(m.message_type==='file')?fileHtml(m)
    :(m.message_type==='voice'&&m.media_path)
    ? `<div class="vm tg"><button type="button" class="vplay tg" data-mid="${esc(m.id)}" data-path="${esc(m.media_path)}" data-ms="${Number(m.media_duration_ms)||0}" aria-label="Воспроизвести">${PLAY_SVG}</button><div class="vw"><div class="wave">${wfHtml(wfOf(m))}</div><div class="vinfo"><span class="vdur">${fmtDur(m.media_duration_ms)}</span>${(mine||vpl().has(m.id))?'':'<i class="vun"></i>'}</div></div></div>`
    : (m.message_type==='image'||m.message_type==='video')
      ? (m.media_deleted_at?`<div class="del">${icn('clock')}Файл удалён (срок хранения истёк)</div>`:`<div class="media${m.message_type==='video'&&Number(m.media_duration_ms)>0?' round':''}${m.message_type==='image'&&m.content==='[[stk]]'?' stk':''}" data-ms="${Number(m.media_duration_ms)||0}" data-path="${esc(m.media_path)}" data-kind="${m.message_type}"></div>`)+(m.content&&m.content!=='[[stk]]'?`<div class="cap">${esc(m.content)}</div>`:'')
      : lnk(m.content||'');
  const who=(current?.type==='group'&&!mine)?`<div class="who">${esc(nameOf(m.sender_id))}</div>`:'';
  const quote=m.reply_to_id?quoteHtml(m.reply_to_id):'';
  const fwd=m.fwd_name?`<div class="fwd">${icn('fwd')}Переслано от <b>${esc(m.fwd_name)}</b></div>`:'';
  div.innerHTML=`${who}${fwd}${quote}${body}<div class="t">${m.expires_at?`<span class="tmr-w">${icn('timer')}<span class="tmr"></span></span>`:''}${m.edited_at?'<span class="ed">изм.</span>':''}<span class="tm">${time(m.created_at)}</span>${mine?' <span class="tick"></span>':''}</div><div class="rx"></div>`;
  div.classList.toggle('hasrnd',!!div.querySelector('.media.round'));
  if(mine) paintTick(div.querySelector('.tick'),m.created_at);
  div.querySelectorAll('.media').forEach(lazyMedia);
  if(m.reply_to_id) fillQuote(div,m.reply_to_id).catch(()=>{});
  renderReactions(m.id);
}
let lastDay='',lastSnd=null,lastTm=0,unreadFrom=0,unrDone=true,newCnt=0;
const SKM='<div class="skm"></div><div class="skm me"></div><div class="skm s"></div><div class="skm me s"></div><div class="skm"></div>';
function appendMessage(m,bulk) {
  if(!current || m.conversation_id!==current.id) return;
  if(hiddenIds.has(m.id)) return;
  if(msgMap.has(m.id)) return;
  if(m.expires_at&&Date.parse(m.expires_at)<=Date.now()) return;
  msgMap.set(m.id,m);
  const ms=$('msgs'), near=!bulk&&(m.sender_id===me?.id||ms.scrollHeight-ms.scrollTop-ms.clientHeight<160);
  const div=document.createElement('div'); div.dataset.id=m.id;
  const dt=new Date(m.created_at), dk=dt.toDateString();
  if(dk!==lastDay){ lastDay=dk; lastSnd=null; const ds=document.createElement('div'); ds.className='dsep'; const t0=new Date(), y0=new Date(Date.now()-864e5); ds.textContent=dk===t0.toDateString()?'Сегодня':dk===y0.toDateString()?'Вчера':dt.toLocaleDateString(window.LC,{day:'numeric',month:'long',year:dt.getFullYear()===t0.getFullYear()?undefined:'numeric'}); ms.appendChild(ds); }
  if(!unrDone&&unreadFrom&&m.sender_id!==me?.id&&dt.getTime()>unreadFrom){ unrDone=true; const u=document.createElement('div'); u.className='dsep unr'; u.textContent='Непрочитанные сообщения'; ms.appendChild(u); lastSnd=null; }
  if(lastSnd===m.sender_id&&dt-lastTm<180000&&!m.deleted_at) div.dataset.g='1';
  lastSnd=m.sender_id; lastTm=dt;
  fillMessage(div,m);
  ms.appendChild(div); if(near) ms.scrollTop=ms.scrollHeight; else if(!bulk&&m.sender_id!==me?.id){ newCnt++; sdUpd(); }
}
function refreshMessage(m){
  const old=msgMap.get(m.id); m={...old,...m}; msgMap.set(m.id,m);
  if(hiddenIds.has(m.id)) return;
  const div=$('msgs').querySelector(`[data-id="${m.id}"]`);
  if(div) fillMessage(div,m);
  $('msgs').querySelectorAll(`.q[data-goto="${m.id}"]`).forEach(q=>{ q.outerHTML=quoteHtml(m.id); });
}
function renderReactions(mid){
  const div=$('msgs').querySelector(`[data-id="${mid}"]`); if(!div) return;
  const box=div.querySelector('.rx'); if(!box) return;
  const by={}; for(const r of reactions.filter(x=>x.message_id===mid)){ (by[r.emoji]=by[r.emoji]||[]).push(r.user_id); }
  box.innerHTML=Object.entries(by).map(([e,u])=>`<button type="button" class="rxc ${u.includes(me.id)?'mine':''}" data-mid="${mid}" data-e="${e}">${e} ${u.length}</button>`).join('');
}
function renderAllReactions(){ $('msgs').querySelectorAll('.m').forEach(d=>renderReactions(d.dataset.id)); }
async function loadReactions(){
  if(!current) return; const id=current.id;
  const {data,error}=await client.from('reactions').select('message_id,user_id,emoji,messages!inner(conversation_id)').eq('messages.conversation_id',id);
  if(error){ if(!reactWarned){ reactWarned=true; toast('Реакции: '+error.message); } return; }
  if(!current||current.id!==id) return;
  reactions=(data||[]).map(r=>({message_id:r.message_id,user_id:r.user_id,emoji:r.emoji}));
  renderAllReactions();
}
async function toggleReaction(mid,emoji){
  const before=reactions.slice();
  const same=reactions.find(r=>r.message_id===mid&&r.user_id===me.id&&r.emoji===emoji);
  try{
    if(same){
      reactions=reactions.filter(r=>r!==same); renderReactions(mid);
      const {error}=await client.from('reactions').delete().eq('message_id',mid).eq('user_id',me.id).eq('emoji',emoji);
      if(error) throw error;
    } else {
      reactions.push({message_id:mid,user_id:me.id,emoji}); renderReactions(mid);
      let {error}=await client.from('reactions').insert({message_id:mid,user_id:me.id,emoji});
      if(error&&error.code==='23505'){
        reactions=reactions.filter(r=>!(r.message_id===mid&&r.user_id===me.id&&r.emoji!==emoji)); renderReactions(mid);
        ({error}=await client.from('reactions').update({emoji}).eq('message_id',mid).eq('user_id',me.id));
      }
      if(error) throw error;
    }
  }catch(e){ reactions=before; renderReactions(mid); toast('Реакция: '+(e.message||e)); }
}
/* ---- v0.31: черновики и поиск по чату ---- */
const dkey=id=>'kotak_draft_'+(me?.id||'0')+'_'+id;
const getDraft=id=>{ try{ return localStorage.getItem(dkey(id))||''; }catch(e){ return ''; } };
function saveDraft(){ if(!current||editing) return; const v=$('text').value; try{ if(v.trim()) localStorage.setItem(dkey(current.id),v); else localStorage.removeItem(dkey(current.id)); }catch(e){} }
let msLimit=100,msMore=false,msBusy=false;
let msAtBottom=true;
{ const ms=$('msgs'), stick=()=>{ if(msAtBottom) ms.scrollTop=ms.scrollHeight; };
  const sd=document.createElement('button'); sd.type='button'; sd.id='sd'; sd.hidden=true; sd.setAttribute('aria-label','Вниз'); sd.innerHTML='<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg><b></b>'; ms.parentElement.appendChild(sd);
  window.sdUpd=()=>{ const show=!msAtBottom&&!!current; sd.hidden=!show; const b=sd.querySelector('b'); b.textContent=newCnt>99?'99+':newCnt; b.hidden=!newCnt; };
  sd.onclick=()=>{ ms.scrollTo({top:ms.scrollHeight,behavior:'smooth'}); newCnt=0; };
  ms.addEventListener('scroll',()=>{ msAtBottom=ms.scrollHeight-ms.scrollTop-ms.clientHeight<140; if(msAtBottom) newCnt=0; sdUpd(); if(ms.scrollTop<150&&msMore&&!msBusy&&current){ msBusy=true; msLimit+=100; loadMessages(true).catch(()=>{}).finally(()=>{ msBusy=false; }); } },{passive:true});
  ms.addEventListener('load',stick,true); ms.addEventListener('loadedmetadata',stick,true); }
{ const el=$('chat-list'), d=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
  Object.defineProperty(el,'innerHTML',{get(){ return d.get.call(this); },set(v){ if(d.get.call(this)===v) return; d.set.call(this,v); }}); }
let rsT=null;
function rsClose(){ const b=$('rs-bar'); if(b){ b.hidden=true; $('rs-res').innerHTML=''; } }
function rsOpen(){ if(!current) return; $('rs-bar').hidden=false; $('rs-in').value=''; $('rs-res').innerHTML=''; $('rs-in').focus(); }
function rsMark(t,q){ let o='',l=t.toLowerCase(),k=q.toLowerCase(),p=0,i; while((i=l.indexOf(k,p))>-1){ o+=esc(t.slice(p,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'; p=i+q.length; } return o+esc(t.slice(p)); }
async function rsRun(){
  if(!current) return; const q=$('rs-in').value.trim(), box=$('rs-res'), cid=current.id;
  if(q.length<2){ box.innerHTML=''; return; }
  let qy=client.from('messages').select('id,content,created_at').eq('conversation_id',cid).is('deleted_at',null).ilike('content','%'+q.replace(/[\\%_]/g,'\\$&')+'%');
  const clAt=currentChat()?.cleared_at; if(clAt) qy=qy.gt('created_at',clAt);
  const {data,error}=await qy.order('created_at',{ascending:false}).limit(30);
  if(!current||current.id!==cid||$('rs-in').value.trim()!==q) return;
  if(error){ box.innerHTML='<p>'+esc(error.message)+'</p>'; return; }
  if(!data.length){ box.innerHTML='<p>Ничего не найдено</p>'; return; }
  box.innerHTML=data.map(m=>{ const c=String(m.content||''), i=Math.max(0,c.toLowerCase().indexOf(q.toLowerCase())-30); return `<button type="button" data-id="${m.id}">${i>0?'…':''}${rsMark(c.slice(i,i+120),q)}<small>${new Date(m.created_at).toLocaleString(LC,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></button>`; }).join('');
}
$('rs-btn').onclick=rsOpen; $('rs-x').onclick=rsClose;
$('rs-in').addEventListener('input',()=>{ clearTimeout(rsT); rsT=setTimeout(rsRun,300); });
$('rs-res').onclick=e=>{ const b=e.target.closest('[data-id]'); if(!b) return; const t=$('msgs').querySelector(`[data-id="${b.dataset.id}"]`); rsClose(); if(t){ t.scrollIntoView({block:'center',behavior:'smooth'}); t.classList.add('flash'); setTimeout(()=>t.classList.remove('flash'),1200); } else toast('Сообщение выше в истории'); };
async function loadMessages(keep) {
  const cid=current.id; let qy=client.from('messages').select('*').eq('conversation_id',cid); const clAt=currentChat()?.cleared_at; if(clAt) qy=qy.gt('created_at',clAt);
  const {data,error}=await qy.order('created_at',{ascending:false}).limit(msLimit);
  if(current?.id!==cid) return;
  if(error) { toast(error.message); return; }
  msMore=(data||[]).length>=msLimit;
  const ms=$('msgs'), ph=ms.scrollHeight, pt=ms.scrollTop; if(!keep) ms.classList.add('init');
  ms.innerHTML=''; lastDay=''; lastSnd=null; msgMap=new Map(); reactions=[]; if(!keep) msAtBottom=true;
  (data||[]).slice().reverse().filter(m=>!m.expires_at||Date.parse(m.expires_at)>Date.now()).forEach(m=>appendMessage(m,true)); unrDone=true; unreadFrom=0;
  mcSave(cid,data); const ud=keep?null:ms.querySelector('.dsep.unr'); if(ud) msAtBottom=false;
  if(keep){ ms.scrollTop=ms.scrollHeight-ph+pt; }
  else { if(ud){ const go=()=>{ if(current?.id===cid) ms.scrollTop=Math.max(0,ud.offsetTop-90); }; go(); requestAnimationFrame(()=>{ go(); ms.classList.remove('init'); }); [80,250].forEach(t=>setTimeout(go,t)); } const bt=()=>{ if(current?.id===cid&&msAtBottom) ms.scrollTop=ms.scrollHeight; }; bt(); requestAnimationFrame(()=>{ bt(); ms.classList.remove('init'); }); [80,250,600,1200].forEach(t=>setTimeout(bt,t)); }
  await loadReactions();
}
let lastFail=null;
async function sendMessage(event) {
  event.preventDefault(); if(rec){ stopRecording(true); return; }
  const content=$('text').value.trim(); if(!content||!current) return;
  if(budCmd(content)||dbtCmd(content)||plnCmd(content)) return;
  if(editing){
    const ed=editing, old=msgMap.get(ed.id);
    if(old && old.content===content){ cancelEdit(); return; }
    const {error}=await client.rpc('edit_message',{msg:ed.id,new_content:content});
    if(error){ toast('Изменение: '+error.message); return; }
    cancelEdit(); stopTyping();
    refreshMessage({id:ed.id,content,edited_at:new Date().toISOString()}); loadChats().catch(()=>{}); return;
  }
  $('text').value=''; $('text').style.height='auto'; stopTyping(); syncBtns(); saveDraft(); kbAfter();
  const rid=replyTo?.id||null;
  const row={conversation_id:current.id,sender_id:me.id,content,message_type:'text'}; if(rid) row.reply_to_id=rid; stampRow(row,current.id); if(silentNext){ row.silent=true; silentNext=false; }
  const cid0=current.id, tmpId='tmp-'+Date.now()+Math.random().toString(36).slice(2,6);
  appendMessage({...row,id:tmpId,created_at:new Date().toISOString()}); replyTo=null; $('reply-bar').hidden=true;
  failedMsgs.set(tmpId,{row,cid:cid0,rid,content}); sendRow(tmpId);
}
/* 0.57.1: неотправленное сообщение остаётся в чате с красным значком и повтором по тапу */
const failedMsgs=new Map();
const TICKF='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 7v6.5M12 16.6v.1"/></svg>';
function markFailed(tEl){ if(!tEl) return; tEl.classList.add('failed'); const t=tEl.querySelector('.tick'); if(t){ t.className='tick fail'; t.innerHTML=TICKF; } if(!tEl.querySelector('.sfail')){ const d=document.createElement('div'); d.className='sfail'; d.textContent='Ошибка отправки · нажми, чтобы повторить'; tEl.appendChild(d); } }
async function sendRow(tmpId){
  const f=failedMsgs.get(tmpId); if(!f) return; const {row,cid,content}=f; let tEl=$('msgs').querySelector(`[data-id="${tmpId}"]`);
  if(tEl){ tEl.classList.remove('failed'); tEl.querySelector('.sfail')?.remove(); const t=tEl.querySelector('.tick'); if(t){ t.className='tick pend'; t.innerHTML=TICKP; } }
  let data=null, error=null;
  try{
    let dup=null; if(f.tried){ try{ const {data:ex}=await client.from('messages').select('*').eq('conversation_id',cid).eq('sender_id',me.id).eq('content',content).gte('created_at',new Date(f.t0-15000).toISOString()).order('created_at',{ascending:false}).limit(1); dup=(ex&&ex[0])||null; }catch(e){} }
    f.tried=true; f.t0=f.t0||Date.now();
    if(dup) data=dup; else { const r=await client.from('messages').insert(row).select().single(); data=r.data; error=r.error; }
  }catch(e){ error=e||{message:'нет сети'}; }
  tEl=$('msgs').querySelector(`[data-id="${tmpId}"]`);
  if(error||!data){ markFailed(tEl); toast('Ошибка отправки'); return; }
  failedMsgs.delete(tmpId); msgMap.delete(tmpId);
  if(msgMap.has(data.id)) tEl?.remove();
  else if(tEl){ msgMap.set(data.id,data); tEl.classList.remove('failed'); tEl.querySelector('.sfail')?.remove(); tEl.dataset.id=data.id; fillMessage(tEl,data); }
  else appendMessage(data);
  loadChats().catch(()=>{});
}
const fmtDur=ms=>{ const s=Math.round((Number(ms)||0)/1000); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
function syncBtns(){ if(rec) return; const has=$('text').value.trim().length>0; $('mic').hidden=has; $('send-btn').hidden=!has; }
function setRecUI(on,locked){ $('text').hidden=on; $('attach').hidden=on; $('rec-once').hidden=!(on&&locked); $('recbar').hidden=!on;
  if(on){ $('mic').hidden=!!locked; $('send-btn').hidden=!locked; $('mic').classList.toggle('hold',!locked); $('rec-hint').hidden=!!locked; $('rec-wave').hidden=!locked; $('rec-cancel').hidden=!locked; }
  else{ const m=$('mic'); m.classList.remove('hold'); ['--tx','--ty','--lv'].forEach(k=>m.style.removeProperty(k)); $('recbar').style.removeProperty('--cp'); syncBtns(); } }

let rec=null;
const VN_MAX=60000, VN_N=640;
const camC=f=>({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:{ideal:1},sampleRate:{ideal:48000}},video:{facingMode:f||'user',width:{ideal:960},height:{ideal:960},frameRate:{ideal:30}}});
const getStream=kind=>navigator.mediaDevices.getUserMedia(kind==='video'?camC('user'):{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:{ideal:1},sampleRate:{ideal:48000}}});
let recStarting=false;
async function startRecording(kind='voice',pre){
  if(!current||rec||recStarting) return; recStarting=true; clearTimeout(vnT); setOnce(false,true);
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder) { recStarting=false; return toast('Запись голоса не поддерживается в этом браузере.'); }
  const video=kind==='video'; let stream0=null;
  try{
    let stream=pre?await pre.catch(()=>null):null; if(!stream||!stream.active) stream=await getStream(kind); stream0=stream;
    let rs=stream, cv=null, pv=null;
    const r={stream,chunks:[],start:Date.now(),ms:0,cancelled:false,convId:current.id,kind,front:true,locked:false,extra:[]};
    if(video){
      pv=$('vn-v'); pv.srcObject=new MediaStream(stream.getVideoTracks()); pv.classList.add('mir'); await pv.play().catch(()=>{});
      cv=document.createElement('canvas'); cv.width=cv.height=VN_N; const cx=cv.getContext('2d');
      const ring=$('vn-p'); ring.style.strokeDashoffset='304.5';
      const draw=()=>{ if(rec!==r&&!r.drawStop) return; const w=pv.videoWidth,h=pv.videoHeight; if(w&&h){ const s=Math.min(w,h); cx.save(); if(r.front){ cx.translate(VN_N,0); cx.scale(-1,1); } cx.drawImage(pv,(w-s)/2,(h-s)/2,s,s,0,0,VN_N,VN_N); cx.restore(); }
        ring.style.strokeDashoffset=String(304.5*(1-Math.min(1,(Date.now()-r.start)/VN_MAX))); $('vn-ov').classList.toggle('warn',Date.now()-r.start>50000); if(!r.drawStop) r.raf=requestAnimationFrame(draw); };
      r.draw=draw;
      rs=new MediaStream([...cv.captureStream(30).getVideoTracks(),...stream.getAudioTracks()]); r.extra=rs.getTracks();
    }
    const mimes=video?['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4']:['audio/webm;codecs=opus','audio/webm','audio/mp4'];
    const mime=mimes.find(t=>MediaRecorder.isTypeSupported(t))||'';
    const opt=video?{videoBitsPerSecond:3500000,audioBitsPerSecond:128000}:{audioBitsPerSecond:96000}; if(mime) opt.mimeType=mime;
    const mr=new MediaRecorder(rs,opt); r.mr=mr;
    mr.ondataavailable=e=>{ if(e.data&&e.data.size) r.chunks.push(e.data); };
    mr.onstop=()=>finishRecording(r);
    startLevel(r,stream);
    mr.start(250); rec=r; stopTyping(); noteRecTyping(video?'video':'voice'); setRecUI(true,false); $('rec-time').textContent='0:00';
    $('vn-lock').hidden=false; $('vn-lock').style.removeProperty('--lk'); buildWave();
    if(video){ showVn(); $('vn-flip').hidden=true; r.draw(); }
    r.timer=setInterval(()=>{ const ms=Date.now()-r.start; $('rec-time').textContent=fmtDur(ms); if(ms>(video?VN_MAX:600000)) stopRecording(true); },250);
  }catch(e){ if(!rec){ try{ stream0?.getTracks().forEach(t=>t.stop()); }catch(_){} } toast(video?'Нет доступа к камере или микрофону. Разреши их для сайта.':'Нет доступа к микрофону. Разреши его для сайта в настройках Chrome.'); }
  recStarting=false;
}
let vnT=0;
function showVn(){ const o=$('vn-ov'); clearTimeout(vnT); o.hidden=false; void o.offsetWidth; o.classList.add('on'); }
function hideVn(cancel){ const o=$('vn-ov'); o.classList.toggle('cx',!!cancel); o.classList.remove('on'); clearTimeout(vnT); vnT=setTimeout(()=>{ o.hidden=true; o.classList.remove('cx','warn'); const pv=$('vn-v'); pv.srcObject=null; },320); }
function startLevel(r,stream){
  try{ const AC=window.AudioContext||window.webkitAudioContext; if(!AC||!stream.getAudioTracks().length) return;
    const ac=new AC(), an=ac.createAnalyser(); an.fftSize=256; ac.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(an);
    const buf=new Uint8Array(an.fftSize), mic=$('mic'), wrap=document.querySelector('.vn-wrap'); let lv=0, ls=0; r.ac=ac; r.wf=[];
    const tick=()=>{ if(r.drawStop) return; an.getByteTimeDomainData(buf); let s=0; for(let i=0;i<buf.length;i++){ const v=(buf[i]-128)/128; s+=v*v; }
      lv=lv*.72+Math.min(1,Math.sqrt(s/buf.length)*5)*.28; const nw=performance.now(); if(nw-ls>=80){ ls=nw; r.wf.push(lv); const w=$('rec-wave'); if(!w.hidden){ const k=w.children; for(let q=0;q<k.length-1;q++) k[q].style.height=k[q+1].style.height; k[k.length-1].style.height=Math.max(12,Math.round(lv*100))+'%'; } } const t=lv.toFixed(3); mic.style.setProperty('--lv',t); wrap?.style.setProperty('--lv',t); r.lraf=requestAnimationFrame(tick); };
    tick();
  }catch(e){}
}
function buildWave(){ const w=$('rec-wave'); if(!w.children.length) w.innerHTML='<i></i>'.repeat(30); [...w.children].forEach(i=>i.style.height='12%'); }
function lockRec(){ if(!rec||rec.locked) return; rec.locked=true; setRecUI(true,true); $('vn-lock').hidden=true; if(rec.kind==='video') $('vn-flip').hidden=false; navigator.vibrate?.(10); }
async function flipCam(){
  const r=rec; if(!r||r.kind!=='video'||r.flipping) return; r.flipping=true;
  const pv=$('vn-v'), gum=c=>navigator.mediaDevices.getUserMedia(c), want=r.front?'environment':'user';
  const vc=f=>({video:{facingMode:f,width:{ideal:720},height:{ideal:720},frameRate:{ideal:30}}});
  try{
    pv.srcObject?.getTracks().forEach(t=>t.stop()); r.camStream?.getTracks().forEach(t=>t.stop()); r.stream.getVideoTracks().forEach(t=>t.stop());
    let ns; try{ ns=await gum(vc({exact:want})); }catch(_){ ns=await gum(vc(want)); }
    pv.srcObject=ns; r.front=!r.front; pv.classList.toggle('mir',r.front); r.camStream=ns; await pv.play().catch(()=>{});
  }catch(e){
    try{ const back=await gum(vc(r.front?'user':'environment')); pv.srcObject=back; r.camStream=back; pv.classList.toggle('mir',r.front); await pv.play().catch(()=>{}); }catch(_){}
    toast('Не удалось переключить камеру');
  }
  r.flipping=false;
}
function stopRecording(send){
  const r=rec; if(!r) return; rec=null; stopTyping();
  r.cancelled=!send; r.ms=Date.now()-r.start; clearInterval(r.timer);
  if(r.mr.state!=='inactive') r.mr.stop();
  r.drawStop=true; cancelAnimationFrame(r.raf);
  r.stream.getTracks().forEach(t=>t.stop()); r.camStream?.getTracks().forEach(t=>t.stop()); r.extra?.forEach(t=>t.stop());
  $('vn-lock').hidden=true; cancelAnimationFrame(r.lraf); r.ac?.close?.().catch?.(()=>{}); if(r.kind==='video') hideVn(!send);
  setRecUI(false);
}
async function finishRecording(r){
  if(r.cancelled||!r.chunks.length) return;
  if(r.ms<700) return toast('Слишком короткое сообщение');
  const video=r.kind==='video';
  try{
    const type=(r.mr.mimeType||(video?'video/webm':'audio/webm')).split(';')[0];
    const ext=type.includes('mp4')?(video?'mp4':'m4a'):'webm';
    const blob=new Blob(r.chunks,{type});
    const path=`${r.convId}/${me.id}/${Date.now()}.${ext}`;
    const bucket=video?'media':'voice';
    const up=await client.storage.from(bucket).upload(path,blob,{contentType:type});
    if(up.error) throw up.error;
    const row={conversation_id:r.convId,sender_id:me.id,content:video?'':wfEncode(r.wf),message_type:video?'video':'voice',media_path:path,media_duration_ms:Math.min(r.ms,video?VN_MAX:r.ms)};
    if(video&&replyTo?.id&&current?.id===r.convId) row.reply_to_id=replyTo.id; stampRow(row,r.convId,true);
    const {data,error}=await client.from('messages').insert(row).select().single();
    if(error){ client.storage.from(bucket).remove([path]).catch(()=>{}); throw error; }
    if(row.reply_to_id){ replyTo=null; $('reply-bar').hidden=true; }
    appendMessage(data); loadChats().catch(()=>{});
  }catch(e){ toast((video?'Кружок':'Голосовое')+' не отправлено: '+(e.message||e)); }
}

let voiceAudio=null, voiceBtn=null, voiceTok=null, voiceWant=null;
const vIcon=(btn,st)=>{ if(btn.classList.contains('tg')) btn.innerHTML=st==='play'?PLAY_SVG:st==='pause'?PAUSE_SVG:LOAD_SVG; else btn.innerHTML=st==='play'?PLAY_SVG:st==='pause'?PAUSE_SVG:LOAD_SVG; btn.classList.toggle('on',st==='pause'); };
function vProg(btn,p){ const vm=btn.parentElement, w=vm.querySelector('.wave'); if(w){ const bars=w.children, n=Math.round(bars.length*p); for(let k=0;k<bars.length;k++) bars[k].classList.toggle('on',k<n); } else { const i=vm.querySelector('.vbar i'); if(i) i.style.width=(p*100)+'%'; } }
function stopVoice(){
  if(typeof stopSong==='function') stopSong();
  window.sphMusicPause?.();
  if(voiceAudio){ if(voiceBtn&&!voiceAudio.ended) vposSet(voiceBtn.dataset.mid,voiceAudio.currentTime); const a0=voiceAudio; voiceAudio=null; a0.pause(); a0.removeAttribute('src'); try{ a0.load(); }catch(_){} }
  mpHide('voice'); if(voiceBtn){ vIcon(voiceBtn,'play'); vProg(voiceBtn,0); const d=voiceBtn.parentElement.querySelector('.vdur'); if(d&&voiceBtn.classList.contains('tg')) d.textContent=fmtDur(voiceBtn.dataset.ms); voiceBtn=null; }
}
async function toggleVoice(btn){
  if(voiceBtn===btn&&voiceAudio){ voiceAudio.paused?voiceAudio.play():voiceAudio.pause(); return; }
  stopVoice(); document.querySelectorAll('.media.round[data-mode=sound]').forEach(roundReset); vIcon(btn,'load');
  try{
    const tok=voiceTok=Symbol(); voiceWant=btn; const {data,error}=await vSigned(btn.dataset.path);
    if(error) throw error;
    if(voiceTok!==tok){ if(voiceWant!==btn) vIcon(btn,'play'); return; }
    const a=vTake(btn.dataset.path)||new Audio(data.signedUrl); a.preload='auto'; try{ a.preservesPitch=true; }catch(_){} voiceAudio=a; voiceBtn=btn;
    const dur=btn.parentElement.querySelector('.vdur'), tg=btn.classList.contains('tg'); const vmid=btn.dataset.mid, vp0=vposGet(vmid); if(vp0>2) a.addEventListener('loadedmetadata',()=>{ if(Number.isFinite(a.duration)&&vp0<a.duration-1.5) try{ a.currentTime=vp0; }catch(_){} },{once:true}); let vpT=0;
    a.ontimeupdate=()=>{ if(Date.now()-vpT>1500){ vpT=Date.now(); vposSet(vmid,a.currentTime); } const total=Number.isFinite(a.duration)?a.duration:(Number(btn.dataset.ms)/1000); if(total>0) vProg(btn,Math.min(1,a.currentTime/total)); if(tg&&dur) dur.textContent=fmtDur(a.currentTime*1000); };
    a.playbackRate=MPS[mpI]; a.onplay=()=>{ vPrefetch(nextVoiceBtn(btn)); mpShow('voice',btn); vIcon(btn,'pause'); markPlayed(btn.dataset.mid); btn.parentElement.querySelector('.vun')?.remove(); }; a.onpause=()=>{ if(!a.ended) vIcon(btn,'play'); mpPaint(); };
    a.onended=()=>{ vposSet(vmid,0); const nb=nextVoiceBtn(btn); stopVoice(); if(nb) setTimeout(()=>toggleVoice(nb),250); };
    await a.play();
  }catch(e){ vIcon(btn,'play'); voiceBtn=null; voiceAudio=null; toast('Не удалось воспроизвести: '+(e.message||e)); }
}

let roomPushed=false, cardPushed=false;
function closeRoom(){ secRoom=false; applySecure(); updateFlagChip(); rsClose(); pinnedId=null; pinList=[]; pinIdx=0; $('pin-bar').hidden=true; $('card').hidden=true; cardPushed=false; cancelEdit(); stopTyping(); stopRecording(false); stopVoice(); $('app').dataset.view='list'; current=null; replyTo=null; $('reply-bar').hidden=true; $('room').hidden=true; $('empty').hidden=false; renderChats(); }
window.addEventListener('popstate',()=>{ if(igClose()) return; if(typeof svPop==='function'&&svPop()) return; if(lbSkip>0){ lbSkip--; return; } if(lbPushed){ lbPushed=false; lbHide(); return; } if(pageDepth>0){ pageDepth--; const o=[...document.querySelectorAll('.page:not([hidden])')].pop(); if(o) o.hidden=true; return; } if(!$('card').hidden){ $('card').hidden=true; cardPushed=false; return; } roomPushed=false; if($('app').dataset.view==='room') closeRoom(); });
function setTab(tab) { if(tab==='profile') setTimeout(()=>loadMyStories().catch(()=>{}),0);
  for(const name of ['chats','contacts','settings','profile']) $('pane-'+name).hidden=name!==tab;
  $('side').dataset.tab=tab;
  document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
}
async function logout() { try{ mcClear(); }catch(_){} if(me) accSave(accList().filter(x=>x.id!==me.id)); isAdm=false; admUsers=[]; tickets=[]; adminLog=[]; if(admCh){ client.removeChannel(admCh); admCh=null; } renderSettingsMain(); if(call) endCall('remote',true); await stopCalls(); await stopRealtime(); await stopPresence(); await dropPush(); await client.auth.signOut(); current=null; chats=[]; $('app').hidden=true; $('auth-wrap').hidden=false; setAuthMode('login'); }
$('auth-form').addEventListener('submit',authSubmit);
$('auth-seg').onclick=e=>{ const b=e.target.closest('button[data-mode]'); if(b&&b.dataset.mode!==authMode) setAuthMode(b.dataset.mode); };
$('auth-form').addEventListener('input',()=>{ $('auth-error').textContent=''; }); $('auth-password').addEventListener('input',paintPass); $('auth-password2').addEventListener('input',paintPass);
$('auth-form').addEventListener('click',e=>{ const b=e.target.closest('[data-eye]'); if(!b) return; const i=$(b.dataset.eye), show=i.type==='password'; i.type=show?'text':'password'; b.textContent=show?'Скрыть':'Показать'; });
$('auth-form').addEventListener('reset',()=>$('auth-form').querySelectorAll('[data-eye]').forEach(b=>{ $(b.dataset.eye).type='password'; b.textContent='Показать'; }));
/* ---- 0.51.0: несколько аккаунтов, имя контакта только для себя ---- */
const ACC_KEY='kotak_accs';
const accList=()=>{ try{ return JSON.parse(localStorage.getItem(ACC_KEY)||'[]'); }catch(e){ return []; } };
const accSave=a=>{ try{ localStorage.setItem(ACC_KEY,JSON.stringify(a.slice(0,5))); }catch(e){} };
function accStore(ses){ try{ if(!me||!ses||ses.user?.id!==me.id) return; const a=accList(), i=a.findIndex(x=>x.id===me.id), r={id:me.id,u:me.username,n:me.display_name||me.username,av:me.avatar_url||'',at:ses.access_token,rt:ses.refresh_token}; if(i>=0) a[i]=r; else a.push(r); accSave(a); }catch(e){} }
async function accRemember(){ const {data:{session}}=await client.auth.getSession(); accStore(session); }
async function accSwitch(id){
  const a=accList().find(x=>x.id===id); if(!a||id===me?.id) return; toast('Переключаю аккаунт…');
  try{ await accRemember(); await dropPush(); await client.auth.signOut({scope:'local'}); const {error}=await client.auth.setSession({access_token:a.at,refresh_token:a.rt}); if(error) throw error; location.reload(); }
  catch(e){ accSave(accList().filter(x=>x.id!==id)); toast('Сессия аккаунта истекла — войди заново'); setTimeout(()=>location.reload(),1200); }
}
async function accAdd(){
  if(accList().length>=5) return toast('Максимум 5 аккаунтов');
  try{ await accRemember(); await dropPush(); await client.auth.signOut({scope:'local'}); }catch(e){} location.reload();
}
async function accLogin(x){
  const {error}=await client.auth.setSession({access_token:x.at,refresh_token:x.rt});
  if(error){ accSave(accList().filter(y=>y.id!==x.id)); accAuthRender(); $('auth-error').textContent='Сессия истекла — войди паролем'; return; }
  await loadSession();
}
function accAuthRender(){
  let d=document.getElementById('acc-auth'); const a=accList(); if(!a.length){ d?.remove(); return; }
  if(!d){ d=document.createElement('div'); d.id='acc-auth'; d.className='acc-auth'; ($('auth-submit').closest('form')||$('auth-wrap')).insertAdjacentElement('afterend',d); }
  d.innerHTML='<p class="tiny muted">Сохранённые аккаунты</p>'+a.map(x=>`<button type="button" class="acc-i" data-id="${esc(x.id)}">${avatar(x.n,false,x.av)}<span>${esc(x.n)}<small>@${esc(x.u)}</small></span></button>`).join('');
  d.onclick=e=>{ const b=e.target.closest('.acc-i'); const x=b&&a.find(y=>y.id===b.dataset.id); if(x) accLogin(x); };
}
function accMenu(){
  document.getElementById('accm')?.remove(); const a=accList(), d=document.createElement('div'); d.id='accm'; d.className='accm';
  d.innerHTML=`<div class="accm-bx"><button type="button" class="accm-add" data-a="add"><i>＋</i>Добавить аккаунт</button><div class="accm-sep"></div>`+a.map(x=>`<button type="button" class="accm-i${x.id===me?.id?' on':''}" data-id="${esc(x.id)}">${avatar(x.n,false,x.av)}<span>${esc(x.n)}</span></button>`).join('')+`</div>`;
  document.body.appendChild(d);
  d.onclick=e=>{ const t=e.target.closest('button'); d.remove(); if(!t) return; if(t.dataset.a==='add') accAdd(); else accSwitch(t.dataset.id); };
}
(function(){ const tb=$('tabs'); let tm=null,fired=false;
  tb.addEventListener('pointerdown',e=>{ if(!e.target.closest('button[data-tab="profile"]')) return; fired=false; clearTimeout(tm); tm=setTimeout(()=>{ fired=true; navigator.vibrate?.(15); accMenu(); },450); });
  ['pointerup','pointercancel','pointerleave'].forEach(t=>tb.addEventListener(t,()=>clearTimeout(tm)));
  tb.addEventListener('pointermove',e=>{ if(Math.abs(e.movementX)+Math.abs(e.movementY)>6) clearTimeout(tm); });
  tb.addEventListener('click',e=>{ if(fired&&e.target.closest('[data-tab="profile"]')){ e.stopImmediatePropagation(); e.preventDefault(); fired=false; } },true);
  tb.addEventListener('contextmenu',e=>e.preventDefault());
})();
let nicks=new Map(), nnCh=null;
async function loadNicks(){ const {data,error}=await client.from('contact_names').select('target_id,name'); nicks=new Map(error?[]:(data||[]).map(x=>[x.target_id,x.name])); }
async function renameContact(){
  const c=currentChat(); if(!c||c.type==='group'||!c.otherId) return;
  const real=(c.participants||[]).find(x=>x.user_id===c.otherId)?.profiles, base=real?.display_name||real?.username||'';
  const v=prompt('Имя контакта — видно только тебе.\nПусто — вернуть «'+base+'»',nicks.get(c.otherId)||c.title); if(v===null) return;
  const name=v.trim().slice(0,40);
  if(!name||name===base){ const {error}=await client.from('contact_names').delete().eq('target_id',c.otherId); if(error) return toast(sqlErr(error)+' (нужен SQL 0.51.0)'); nicks.delete(c.otherId); }
  else{ const {error}=await client.from('contact_names').upsert({owner_id:me.id,target_id:c.otherId,name},{onConflict:'owner_id,target_id'}); if(error) return toast(sqlErr(error)+' (нужен SQL 0.51.0)'); nicks.set(c.otherId,name);
    if(isOwner(c.otherUsername)) client.from('nick_notes').insert({target_id:c.otherId,name}).then(()=>{},()=>{}); }
  await loadChats(); const n=currentChat(); if(n){ $('room-title').innerHTML=nameHtml(n.title,vipOf(n.otherUsername)); renderCard(); } toast('Готово');
}
document.addEventListener('click',e=>{ if(e.target.closest('#card-info [data-nick]')) renameContact(); });
async function ownerNotes(){
  if(!me||!isOwner(me.username)) return;
  const show=r=>toast('@'+r.by_username+' переименовал(а) тебя у себя: «'+r.name+'»'), seen=ids=>client.from('nick_notes').update({seen:true}).in('id',ids).then(()=>{},()=>{});
  const {data}=await client.from('nick_notes').select('id,by_username,name').eq('target_id',me.id).eq('seen',false).order('id');
  (data||[]).forEach((r,i)=>setTimeout(()=>show(r),i*6500)); if(data?.length) seen(data.map(r=>r.id));
  if(nnCh) client.removeChannel(nnCh);
  nnCh=client.channel('nick-notes').on('postgres_changes',{event:'INSERT',schema:'public',table:'nick_notes',filter:'target_id=eq.'+me.id},p=>{ show(p.new); seen([p.new.id]); }).subscribe();
}
$('tabs').onclick=e=>{const b=e.target.closest('button[data-tab]');if(b)setTab(b.dataset.tab);};
$('q').oninput=renderChats;
$('user-search').oninput=()=>{clearTimeout(window.searchTimer);window.searchTimer=setTimeout(searchUsers,250);};
$('contact-list').onclick=e=>{const b=e.target.closest('[data-user]');if(b)startDirectChat(b.dataset.user,b.querySelector('.name')?.textContent);};
$('chat-list').onclick=e=>{if(lpHit){ lpHit=false; return; } const b=e.target.closest('[data-chat]');if(b){const c=chats.find(x=>x.id===b.dataset.chat);if(c)openChat(c);}};
$('back').onclick=()=>{ if(roomPushed) history.back(); else closeRoom(); };
$('composer').onsubmit=sendMessage;
const kbAfter=()=>{ const t=$('text'); if(pref('kb','hide')==='keep') t.focus(); else t.blur(); };
for(const ev of ['pointerdown','mousedown']) $('send-btn').addEventListener(ev,e=>{ if(pref('kb','hide')==='keep') e.preventDefault(); });
const MIC_SVG=$('mic').innerHTML, CAM_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/></svg>';
let recMode='voice'; try{ recMode=localStorage.getItem('kotak_recmode')||'voice'; }catch(e){} if(recMode!=='video') recMode='voice';
function paintMic(anim){ $('mic').innerHTML=recMode==='video'?CAM_SVG:MIC_SVG; $('mic').setAttribute('aria-label',recMode==='video'?'Записать кружок':'Записать голосовое'); if(anim){ const s=$('mic').firstElementChild; s?.classList.remove('swap'); void s?.getBoundingClientRect(); s?.classList.add('swap'); } }
paintMic();
let hold=null;
$('mic').addEventListener('contextmenu',e=>e.preventDefault());
$('mic').addEventListener('pointerdown',e=>{
  if(rec||!current||recStarting) return; e.preventDefault();
  if(hold&&!hold.over){ clearTimeout(hold.t); hold.over=true; }
  const h={x:e.clientX,y:e.clientY,started:false,ready:false,done:false,cancel:false,locked:false,over:false}; hold=h;
  try{ $('mic').setPointerCapture(e.pointerId); }catch(_){}
  if(recMode==='video'&&navigator.mediaDevices?.getUserMedia) h.pre=getStream('video').catch(()=>null);
  h.t=setTimeout(()=>beginHold(h),200);
});
async function beginHold(h){
  if(hold!==h||h.over) return; h.started=true; navigator.vibrate?.(12);
  await startRecording(recMode,h.pre); h.ready=true;
  if(hold!==h){ if(rec&&!h.over) stopRecording(false); return; }
  if(!rec){ h.over=true; return; }
  if(h.cancel){ stopRecording(false); h.over=true; } else if(h.locked) lockRec(); else if(h.done){ stopRecording(true); h.over=true; }
}
$('mic').addEventListener('pointermove',e=>{ const h=hold; if(!h||!h.started||h.over||h.locked) return;
  const dx=e.clientX-h.x, dy=e.clientY-h.y, mic=$('mic');
  mic.style.setProperty('--tx',Math.max(-70,Math.min(0,dx*.55))+'px'); mic.style.setProperty('--ty',Math.max(-60,Math.min(0,dy*.55))+'px');
  $('recbar').style.setProperty('--cp',Math.max(0,Math.min(1,-dx/90)).toFixed(2)); $('vn-lock').style.setProperty('--lk',Math.max(0,Math.min(1,-dy/80)).toFixed(2));
  if(dx<-90){ h.cancel=true; h.done=true; if(h.ready&&rec){ stopRecording(false); h.over=true; navigator.vibrate?.(20); } }
  else if(dy<-80){ h.locked=true; if(h.ready&&rec) lockRec(); } });
const holdEnd=e=>{ const h=hold; if(!h||h.over) return; clearTimeout(h.t);
  if(!h.started){ h.over=true; if(e.type==='pointerup'||e.type==='touchend'){ recMode=recMode==='video'?'voice':'video'; try{ localStorage.setItem('kotak_recmode',recMode); }catch(_){} paintMic(true); toast(recMode==='video'?'Режим: видеокружок':'Режим: голосовое'); } h.pre?.then(s=>s&&s.getTracks().forEach(t=>t.stop())); return; }
  if(h.locked) return; h.done=true;
  if(h.ready&&rec){ stopRecording(e.type!=='pointercancel'&&!h.cancel); h.over=true; } };
['pointerup','pointercancel'].forEach(t=>{ $('mic').addEventListener(t,holdEnd); window.addEventListener(t,holdEnd); });
window.addEventListener('touchend',holdEnd,{passive:true});
document.addEventListener('visibilitychange',()=>{ if(document.hidden&&rec&&!rec.locked) stopRecording(false); });
document.querySelector('.vn-wrap').addEventListener('click',()=>{ if(rec?.locked) flipCam(); });
$('vn-flip').onclick=flipCam;
const rObs=window.IntersectionObserver?new IntersectionObserver(es=>es.forEach(en=>{ const b=en.target,v=b.querySelector('video'); b._vis=en.isIntersecting; if(!v||b.dataset.mode==='sound') return; if(en.isIntersecting){ v.muted=true; v.loop=true; v.play().catch(()=>{}); } else v.pause(); }),{threshold:.55}):null;
function roundReset(b){ const v=b.querySelector('video'); if(!v) return; mpHide('round',b); try{ v.playbackRate=1; }catch(_){} clearInterval(v._t); b.dataset.mode=''; b.classList.remove('snd','playing','pz'); v.muted=true; v.loop=true; b.querySelector('.rdur b').textContent=fmtDur(b.dataset.ms); updateRing(b,0); try{ v.currentTime=0; }catch(_){} if(b._vis!==false) v.play().catch(()=>{}); }
let lastScrub=0, scrub=null, lpFired=0, cLpT=0;
(()=>{ const ms=$('msgs'); let sx=0,sy=0; const cancel=()=>clearTimeout(cLpT);
  ms.addEventListener('pointerdown',e=>{ const rd=e.target.closest('.media.round'); if(!rd) return; sx=e.clientX; sy=e.clientY; cancel();
    cLpT=setTimeout(()=>{ if(scrub) return; lpFired=Date.now(); navigator.vibrate?.(15); rd.closest('.m')?.dispatchEvent(new MouseEvent('click',{bubbles:true})); },480); },true);
  ms.addEventListener('pointermove',e=>{ if(Math.hypot(e.clientX-sx,e.clientY-sy)>10) cancel(); },true);
  ['pointerup','pointercancel','scroll'].forEach(t=>ms.addEventListener(t,cancel,true));
  ms.addEventListener('contextmenu',e=>{ if(e.target.closest('.media.round')) e.preventDefault(); }); })();
function ringStart(b,v){ clearInterval(v._t); const tot=Number(b.dataset.ms)/1000||v.duration||1; v._t=setInterval(()=>{ if(!scrub) updateRing(b,v.currentTime/tot); },33); }
function updateRing(b,p){ p=Math.max(0,Math.min(1,p||0)); const rp=b.querySelector('.rp'), th=b.querySelector('.rt'), du=b.querySelector('.rdur b'), tot=Number(b.dataset.ms)/1000||b.querySelector('video')?.duration||1;
  if(rp) rp.style.strokeDashoffset=String(304.7*(1-p)); if(th){ const an=p*2*Math.PI-Math.PI/2; th.setAttribute('cx',(50+48.5*Math.cos(an)).toFixed(2)); th.setAttribute('cy',(50+48.5*Math.sin(an)).toFixed(2)); }
  if(du&&b.dataset.mode==='sound') du.textContent=fmtDur(p*tot*1000); }
function scrubTo(e){ const {b,v,cx,cy}=scrub; let an=Math.atan2(e.clientY-cy,e.clientX-cx)+Math.PI/2; if(an<0) an+=2*Math.PI; const p=an/(2*Math.PI), tot=Number(b.dataset.ms)/1000||v.duration||1; try{ v.currentTime=Math.max(0,Math.min(tot-.05,p*tot)); }catch(_){} updateRing(b,p); }
const msgsEl=$('msgs');
msgsEl.addEventListener('pointerdown',e=>{ const b=e.target.closest('.media.round.snd'); if(!b) return; const r=b.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
  if(Math.hypot(e.clientX-cx,e.clientY-cy)<r.width/2*0.74) return;
  scrub={b,v:b.querySelector('video'),cx,cy}; b.classList.add('scrub'); e.preventDefault(); try{ b.setPointerCapture(e.pointerId); }catch(_){} scrubTo(e); },true);
msgsEl.addEventListener('pointermove',e=>{ if(scrub){ e.preventDefault(); scrubTo(e); } },true);
const scrubEnd=()=>{ if(scrub){ scrub.b.classList.remove('scrub'); scrub=null; lastScrub=Date.now(); } };
['pointerup','pointercancel'].forEach(t=>window.addEventListener(t,scrubEnd,true));
$('msgs').addEventListener('click',e=>{ if(Date.now()-lastScrub<400||Date.now()-lpFired<700){ e.stopPropagation(); return; } const b=e.target.closest('.media.round.ok'); if(!b) return; const v=b.querySelector('video'); if(!v) return;
  if(b.dataset.mode!=='sound'){ document.querySelectorAll('.media.round[data-mode=sound]').forEach(o=>{ if(o!==b) roundReset(o); }); stopVoice(); b.dataset.mode='sound'; b.classList.add('snd','playing'); v.loop=false; v.muted=false; try{ v.currentTime=0; }catch(_){} v.play().catch(()=>{}); ringStart(b,v); updateRing(b,0); try{ b.scrollIntoView({block:'center',behavior:'smooth'}); }catch(_){} }
  else if(v.paused) v.play().catch(()=>{}); else v.pause(); },true);
$('msgs').addEventListener('play',e=>{ const v=e.target, b=v.closest?.('.media.round'); if(!b||b.dataset.mode!=='sound') return; b.classList.add('playing'); b.classList.remove('pz'); clearInterval(v._t);
  ringStart(b,v); mpShow('round',b); },true);
$('msgs').addEventListener('pause',e=>{ const v=e.target, b=v.closest?.('.media.round'); if(!b||b.dataset.mode!=='sound'||v.ended) return; b.classList.remove('playing'); b.classList.add('pz'); clearInterval(v._t); mpPaint(); },true);
$('msgs').addEventListener('ended',e=>{ const b=e.target.closest?.('.media.round'); if(b) roundReset(b); },true);
const MP={kind:null,el:null}, MPS=[1,1.5,2]; let mpI=0;
const mpMedia=()=>MP.kind==='voice'?voiceAudio:MP.kind==='round'?MP.el?.querySelector('video'):null;
function mpPaint(){ const m=mpMedia(); $('mp-pp').innerHTML=(m&&!m.paused)?PAUSE_SVG:PLAY_SVG; }
function mpShow(kind,el){ MP.kind=kind; MP.el=el; const d=el.closest('.m'), msg=msgMap.get(d?.dataset.id);
  $('mp-t').innerHTML=esc(msg?nameOf(msg.sender_id):'Сообщение')+(msg?' <span>в '+time(msg.created_at)+'</span>':''); $('mp-sp').textContent=(MPS[mpI]===1.5?'1.5':MPS[mpI])+'X';
  const m=mpMedia(); if(m) try{ m.playbackRate=MPS[mpI]; }catch(_){} mpPaint(); $('mplay').hidden=false; }
function mpHide(kind,el){ if(MP.kind!==kind||(el&&MP.el!==el)) return; MP.kind=null; MP.el=null; $('mplay').hidden=true; }
$('mp-pp').onclick=()=>{ const m=mpMedia(); if(!m) return; m.paused?m.play().catch(()=>{}):m.pause(); };
$('mp-sp').onclick=()=>{ mpI=(mpI+1)%MPS.length; $('mp-sp').textContent=(MPS[mpI]===1.5?'1.5':MPS[mpI])+'X'; const m=mpMedia(); if(m) try{ m.playbackRate=MPS[mpI]; }catch(_){} };
$('mp-x').onclick=()=>{ if(MP.kind==='voice') stopVoice(); else if(MP.kind==='round'&&MP.el) roundReset(MP.el); MP.kind=null; MP.el=null; $('mplay').hidden=true; };
$('mp-t').onclick=()=>{ try{ MP.el?.closest('.m')?.scrollIntoView({block:'center',behavior:'smooth'}); }catch(_){} };
$('rec-cancel').onclick=()=>stopRecording(false);
$('text').addEventListener('input',()=>{ noteTyping(); syncBtns(); saveDraft(); const t=$('text'); t.style.height='auto'; t.style.height=Math.min(t.scrollHeight,140)+'px'; });
$('text').addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey&&!matchMedia('(pointer:coarse)').matches){ e.preventDefault(); $('composer').requestSubmit(); } });
$('h-theme').onclick=()=>{ setPref('theme',pref('theme','dark')==='light'?'dark':'light'); applyPrefs(); renderPageIf(); };
$('m-calls').onclick=()=>{ $('menu').hidden=true; openCalls(); };
$('cp-back').onclick=()=>closePage();
$('cp-body').onclick=e=>{ const r=e.target.closest('[data-cc]'); if(!r) return; const c=chats.find(x=>x.id===r.dataset.cc); if(!c) return; closePage(); setTimeout(()=>{ setTab('chats'); openChat(c); },60); };
$('p-view').onclick=openProfilePreview;
$('h-menu').onclick=e=>{ e.stopPropagation(); $('menu').hidden=!$('menu').hidden; };
document.addEventListener('click',e=>{ if(!e.target.closest('#menu')) $('menu').hidden=true; });
$('m-group').onclick=()=>{ $('menu').hidden=true; openGroup(); };
$('m-settings').onclick=()=>{ $('menu').hidden=true; setTab('settings'); };
{ const ce=$('chips'); let lp=null, lpx=0, lpy=0, lpFired=false, dg=null, dragged=false;
  ce.addEventListener('contextmenu',e=>e.preventDefault());
  ce.addEventListener('pointerdown',e=>{ lpFired=false; const b=e.target.closest('button[data-f]'); if(!b||e.target.closest('.x')) return;
    if(chipEdit){ dg={b,sx:e.clientX,moved:false,pid:e.pointerId}; return; }
    lpx=e.clientX; lpy=e.clientY; clearTimeout(lp); lp=setTimeout(()=>{ lp=null; lpFired=true; navigator.vibrate?.(20); chipEdit=true; renderChats(); },480); });
  ce.addEventListener('pointermove',e=>{ if(lp&&Math.hypot(e.clientX-lpx,e.clientY-lpy)>8){ clearTimeout(lp); lp=null; }
    if(!dg) return; const dx=e.clientX-dg.sx; if(!dg.moved){ if(Math.abs(dx)<6) return; dg.moved=true; try{ ce.setPointerCapture(dg.pid); }catch(_){} dg.b.classList.add('drag'); }
    dg.b.style.transform=`translateX(${dx}px)`;
    const r=dg.b.getBoundingClientRect(), cx=r.left+r.width/2, all=[...ce.querySelectorAll('button[data-f]')], i=all.indexOf(dg.b);
    for(let k=0;k<all.length;k++){ if(k===i) continue; const s=all[k].getBoundingClientRect(), mid=s.left+s.width/2;
      if((k>i&&cx>mid)||(k<i&&cx<mid)){ const vl=r.left; dg.b.style.transform=''; if(k>i) all[k].after(dg.b); else all[k].before(dg.b); const nl=dg.b.getBoundingClientRect().left; dg.sx=e.clientX-(vl-nl); dg.b.style.transform=`translateX(${vl-nl}px)`; break; } } });
  ['pointerup','pointercancel'].forEach(t=>ce.addEventListener(t,()=>{ clearTimeout(lp); lp=null; if(!dg) return; const d=dg; dg=null; d.b.style.transform=''; d.b.classList.remove('drag');
    if(d.moved){ dragged=true; setTimeout(()=>{ dragged=false; },300); const fs=getFolders(), ids=[...ce.querySelectorAll('button[data-f]')].map(x=>x.dataset.f); saveFolders(ids.map(id=>fs.find(f=>f.id===id)).filter(Boolean)); chipSig=''; renderChats(); } }));
  ce.onclick=e=>{ if(dragged||lpFired){ lpFired=false; return; }
    const dl=e.target.closest('[data-del]'); if(dl){ delFolder(dl.dataset.del); return; }
    if(e.target.closest('[data-done]')){ chipEdit=false; renderChats(); return; }
    if(e.target.closest('[data-add]')){ openFolderSheet(); return; }
    if(e.target.closest('[data-back]')){ chatFilter='all'; chipSig=''; renderChats(); return; }
    const b=e.target.closest('button[data-f]'); if(!b) return;
    if(chipEdit){ const f=getFolders().find(x=>x.id===b.dataset.f); if(f&&!BUILTIN[f.id]) openFolderSheet(f); return; }
    chatFilter=b.dataset.f; chipSig=''; renderChats(); };
  document.addEventListener('click',e=>{ if(chipEdit&&!e.target.closest('#chips,.fsheet')){ chipEdit=false; renderChats(); } });
  $('arch-open').onclick=()=>{ chatFilter='archive'; chipSig=''; openArchPull(false); renderChats(); };
  const pc=$('pane-chats'); let ty=null;
  pc.addEventListener('touchstart',e=>{ ty=pc.scrollTop<=0?e.touches[0].clientY:null; },{passive:true});
  pc.addEventListener('touchmove',e=>{ if(ty===null||chatFilter==='archive') return; if(e.touches[0].clientY-ty>56){ openArchPull(true); ty=null; } },{passive:true});
  pc.addEventListener('wheel',e=>{ if(pc.scrollTop<=0&&e.deltaY<-30&&chatFilter!=='archive') openArchPull(true); },{passive:true});
  pc.addEventListener('scroll',()=>{ if(pc.scrollTop>70) openArchPull(false); },{passive:true}); }
$('add-contact').onclick=()=>$('user-search').focus();
$('fab').onclick=()=>{ setTab('contacts'); $('user-search').focus(); };
const BIGEMO='❤️ 😂 😍 😭 😘 🥰 😊 😁 😉 😎 🤩 🥳 😏 😒 😞 😔 😢 😡 🤬 😱 😨 😰 🤯 😳 🤔 🤗 🤭 🙄 😴 🤤 😷 🤒 🤡 💩 👻 💀 👽 🤖 🙈 🙉 🙊 💋 💌 💘 💝 💖 💗 💓 💞 💕 💔 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💯 💥 💫 ✨ 🔥 ⚡ 🌈 ⭐ 🎉 🎊 🎁 🏆 👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🖐️ 👋 🤝 🙏 👏 🙌 💪 🫶 🫡 🫠 🥹 🥲 😅 😆 🤣 🥺 😤 😈 👀 🧠 🍀 🌹 🍕 🍔 🍺 ☕ ⚽ 🎵 🚀'.split(' ');
const qrxGet=()=>pref('qrx','❤️');
function buildReactRow(big){ const r=$('react-row'); r.classList.toggle('big',!!big); r.innerHTML=big?BIGEMO.map(x=>`<button data-e="${x}">${x}</button>`).join(''):EMOJI.map(x=>`<button data-e="${x}">${x}</button>`).join('')+'<button data-more="1" aria-label="Ещё">＋</button>'; }
buildReactRow(false);
{ const ms=$('msgs'); let sx=0,sy=0,el=null,dx=0,lock=0;
  ms.addEventListener('touchstart',e=>{ const t=e.touches[0]; el=e.target.closest('.m:not(.deleted)'); sx=t.clientX; sy=t.clientY; dx=0; lock=0; },{passive:true});
  ms.addEventListener('touchmove',e=>{ if(!el) return; const t=e.touches[0], x=t.clientX-sx, y=t.clientY-sy; if(!lock){ if(Math.abs(y)>10) { el=null; return; } if(Math.abs(x)>10) lock=1; else return; } dx=Math.max(-90,Math.min(90,x)); el.style.transition='none'; el.style.transform=`translateX(${dx}px)`; el.classList.toggle('swp',dx<-60); el.classList.toggle('swpr',dx>60); },{passive:true});
  const end=()=>{ if(!el) return; const m=el, hit=Math.abs(dx)>60; m.style.transition=''; m.style.transform=''; m.classList.remove('swp','swpr'); el=null; if(hit){ const msg=msgMap.get(m.dataset.id); if(msg&&!msg.deleted_at){ target={id:m.dataset.id,msg}; cancelEdit(); replyTo={id:target.id}; $('reply-text').textContent=nameOf(msg.sender_id)+': '+previewOf(msg); $('reply-bar').hidden=false; $('text').focus(); try{ navigator.vibrate?.(12); }catch(e){} } } };
  ms.addEventListener('touchend',end); ms.addEventListener('touchcancel',end); }
$('msgs').onclick=e=>{
  if(Date.now()-msgLpT<700) return;
  if(selMode){ const sm=e.target.closest('.m'); if(sm) selToggle(sm); return; }
  { const ig=e.target.closest('[data-ig]'); if(ig){ igClick(ig); return; } }
  { const yb=e.target.closest('[data-ym]'); if(yb){ ymClick(yb); return; } }
  const ph=e.target.closest('.mph'); if(ph){ const box=ph.closest('.media'); delete box.dataset.done; box.dataset.manual='1'; loadMedia(box); return; }
  const wv=e.target.closest('.wave'); if(wv){ const pb0=wv.closest('.vm').querySelector('.vplay'); if(pb0===voiceBtn&&voiceAudio){ const rc=wv.getBoundingClientRect(), tt=Number.isFinite(voiceAudio.duration)?voiceAudio.duration:Number(pb0.dataset.ms)/1000; try{ voiceAudio.currentTime=Math.max(0,Math.min(1,(e.clientX-rc.left)/rc.width))*tt; }catch(_){} } else toggleVoice(pb0); return; }
  const pb=e.target.closest('.vplay'); if(pb){ toggleVoice(pb); return; }
  const chip=e.target.closest('.rxc'); if(chip){ toggleReaction(chip.dataset.mid,chip.dataset.e); return; }
  const q=e.target.closest('.q'); if(q){ const t=$('msgs').querySelector(`[data-id="${q.dataset.goto}"]`); if(t){ t.scrollIntoView({block:'center',behavior:'smooth'}); t.classList.add('flash'); setTimeout(()=>t.classList.remove('flash'),1200); } return; }
  if(e.target.closest('video')||e.target.closest('a')||e.target.closest('.media.round')) return;
  const im=e.target.closest('.media img'); if(im&&!im.closest('.media.stk')){ openLightbox('image',im.closest('.media').dataset.path); return; }
  const m=e.target.closest('.m'); if(!m) return;
  if(m.classList.contains('failed')){ sendRow(m.dataset.id); return; }
  const nw=Date.now(); if(m._lt&&nw-m._lt<320){ m._lt=0; quickReact(m.dataset.id); return; }
  m._lt=nw;
};
/* 0.57.1: меню сообщения — только по удержанию, с вибрацией */
let msgLpT=0;
{ const ms=$('msgs'); let tm=null,x0=0,y0=0; const cancel=()=>{ clearTimeout(tm); tm=null; };
  ms.addEventListener('touchstart',e=>{ cancel(); const m=e.target.closest('.m:not(.deleted)'); if(!m||String(m.dataset.id).startsWith('tmp-')||m.classList.contains('failed')||e.touches.length>1||selMode) return; const t=e.touches[0]; x0=t.clientX; y0=t.clientY; tm=setTimeout(()=>{ tm=null; msgLpT=Date.now(); try{ navigator.vibrate?.(35); }catch(_){} openMsgSheet(m); },380); },{passive:true});
  ms.addEventListener('touchmove',e=>{ if(!tm) return; const t=e.touches[0]; if(Math.abs(t.clientX-x0)>10||Math.abs(t.clientY-y0)>10) cancel(); },{passive:true});
  ms.addEventListener('touchend',cancel); ms.addEventListener('touchcancel',cancel);
  ms.addEventListener('contextmenu',e=>{ const m=e.target.closest('.m:not(.deleted)'); if(!m) return; e.preventDefault(); if(Date.now()-msgLpT<1500||String(m.dataset.id).startsWith('tmp-')||m.classList.contains('failed')) return; msgLpT=Date.now(); try{ navigator.vibrate?.(35); }catch(_){} openMsgSheet(m); }); }
function quickReact(mid){ const msg=msgMap.get(mid); if(!msg||msg.deleted_at) return; try{ navigator.vibrate?.(25); }catch(_){} const m=$('msgs').querySelector(`[data-id="${mid}"]`); if(m){ m.classList.remove('dbl'); void m.offsetWidth; m.classList.add('dbl'); } toggleReaction(mid,qrxGet()); }
function openMsgSheet(m){
  buildReactRow(false);
  const msg=msgMap.get(m.dataset.id); target={id:m.dataset.id,msg};
  $('react-row').querySelectorAll('button').forEach(b=>b.classList.toggle('on',reactions.some(r=>r.message_id===target.id&&r.user_id===me.id&&r.emoji===b.dataset.e)));
  const mine=msg?.sender_id===me.id, del=!!msg?.deleted_at;
  $('react-row').hidden=del; $('act-reply').hidden=del; $('act-sel').hidden=del; const hasT=!!msg?.content&&msg.message_type==='text'; $('act-tr').hidden=del||!hasT; $('act-remind').hidden=del; $('act-fav').hidden=del||!!currentChat()?.secure||!!msg?.once; $('act-copy').hidden=del||!msg?.content||msg.message_type==='voice'||!!currentChat()?.secure; if(currentChat()?.secure||msg?.once) $('act-fwd').hidden=true;
  $('act-fwd').hidden=del||!!currentChat()?.secure||!!msg?.once; $('act-pin').hidden=del; $('act-pin').textContent=isPinned(target.id)?'Открепить':'Закрепить'; $('act-report').hidden=mine||del;
  $('act-edit').hidden=!(mine&&!del&&!['voice','image','video','file'].includes(msg.message_type)); $('act-del-all').hidden=!(mine&&!del);
  $('sheet').hidden=false; msgSheetLayout(m);
}
/* 0.57.1: меню сообщения — сообщение на месте, фон размыт, реакции сверху, действия снизу */
function msgSheetLayout(m){
  const sh=$('sheet'), cl=$('mclone'), rx=$('react-row'), ls=$('act-list'), vw=innerWidth, vh=innerHeight, pad=10;
  const r=(m||sh._src).getBoundingClientRect(); sh._src=m||sh._src; const mine=sh._src.classList.contains('me');
  cl.innerHTML=''; const c=sh._src.cloneNode(true); c.removeAttribute('data-id'); c.classList.remove('dbl','swp','swpr'); c.style.cssText='position:absolute;margin:0;animation:none;transform:none;transition:none;pointer-events:none;overflow:hidden;left:'+r.left+'px;width:'+r.width+'px'; cl.appendChild(c);
  const top0=pad+(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat'))||0)+16, gap=8;
  const rxH=rx.offsetHeight, lsH=ls.offsetHeight, maxM=vh-top0-rxH-lsH-gap*2-pad-16;
  let mh=Math.min(r.height,Math.max(80,maxM)); c.style.maxHeight=mh+'px';
  let t=r.top; if(t-rxH-gap<top0) t=top0+rxH+gap; if(t+mh+gap+lsH>vh-pad-16) t=vh-pad-16-lsH-gap-mh; if(t-rxH-gap<top0) t=top0+rxH+gap;
  c.style.top=t+'px';
  const place=(el,w,right)=>{ let x=right?r.right-w:r.left; x=Math.max(pad,Math.min(vw-pad-w,x)); el.style.left=x+'px'; };
  rx.style.top=(t-rxH-gap)+'px'; place(rx,rx.offsetWidth,mine);
  ls.style.top=(t+mh+gap)+'px'; place(ls,ls.offsetWidth,mine);
}
$('react-row').onclick=e=>{ if(e.target.closest('[data-more]')){ buildReactRow(true); msgSheetLayout(); return; } const b=e.target.closest('[data-e]'); if(!b||!target) return; $('sheet').hidden=true; toggleReaction(target.id,b.dataset.e); };
$('act-copy').onclick=async()=>{
  const t=target?.msg?.content||''; $('sheet').hidden=true; if(!t) return;
  try{ await navigator.clipboard.writeText(t); }catch(e){ const a=document.createElement('textarea'); a.value=t; a.style.cssText='position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try{ document.execCommand('copy'); }catch(_){} a.remove(); }
  toast('Скопировано');
};
$('act-reply').onclick=()=>{
  if(target&&!target.msg?.deleted_at){ cancelEdit(); replyTo={id:target.id}; $('reply-text').textContent=nameOf(target.msg?.sender_id)+': '+previewOf(target.msg); $('reply-bar').hidden=false; }
  $('sheet').hidden=true; $('text').focus();
};
$('reply-x').onclick=()=>{ if(editing) cancelEdit(); replyTo=null; $('reply-bar').hidden=true; };
function cancelEdit(){
  if(!editing) return; editing=null; $('text').value=''; $('text').style.height='auto'; $('reply-bar').hidden=true; syncBtns();
}
$('act-edit').onclick=()=>{
  const msg=target?.msg; $('sheet').hidden=true; if(!msg) return;
  editing={id:msg.id}; replyTo=null;
  $('reply-text').textContent='Изменение: '+previewOf(msg); $('reply-bar').hidden=false;
  const t=$('text'); t.value=msg.content||''; t.style.height='auto'; t.style.height=Math.min(t.scrollHeight,140)+'px'; syncBtns(); t.focus();
};
$('act-del-me').onclick=async()=>{
  const msg=target?.msg; $('sheet').hidden=true; if(!msg) return;
  const {error}=await client.rpc('hide_message',{msg:msg.id});
  if(error){ toast('Удаление: '+error.message); return; }
  hiddenIds.add(msg.id); $('msgs').querySelector(`[data-id="${msg.id}"]`)?.remove();
  if(editing?.id===msg.id) cancelEdit(); if(replyTo?.id===msg.id){ replyTo=null; $('reply-bar').hidden=true; }
  loadChats().catch(()=>{});
};
$('act-del-all').onclick=async()=>{
  const msg=target?.msg; $('sheet').hidden=true; if(!msg) return;
  if(!confirm('Удалить сообщение у всех участников?')) return;
  const {error}=await client.rpc('delete_message_for_all',{msg:msg.id});
  if(error){ toast('Удаление: '+error.message); return; }
  if(editing?.id===msg.id) cancelEdit(); if(replyTo?.id===msg.id){ replyTo=null; $('reply-bar').hidden=true; }
  refreshMessage({id:msg.id,deleted_at:new Date().toISOString(),content:''}); loadChats().catch(()=>{});
};
$('act-close').onclick=()=>$('sheet').hidden=true;
$('sheet').onclick=e=>{if(e.target===$('sheet'))$('sheet').hidden=true;};

let gSel=new Map();
function openGroup(){ gSel=new Map(); $('g-title').value=''; $('g-search').value=''; renderGroupSel(); $('g-results').innerHTML=''; $('group-sheet').hidden=false; }
function renderGroupSel(){ $('g-sel').innerHTML=[...gSel].map(([id,n])=>`<button type="button" class="gchip" data-id="${esc(id)}">${esc(n)} ×</button>`).join(''); }
async function searchGroupUsers(){
  const q=$('g-search').value.trim().toLowerCase();
  if(q.length<2){ $('g-results').innerHTML=''; return; }
  const {data,error}=await client.from('profiles').select('id,username,display_name,avatar_url').ilike('username',`%${q}%`).neq('id',me.id).limit(15);
  if(error){ toast(error.message); return; }
  $('g-results').innerHTML=(data||[]).map(u=>{ const n=u.display_name||u.username; return `<li><button type="button" class="item ${gSel.has(u.id)?'on':''}" data-gid="${esc(u.id)}" data-name="${esc(n)}">${avatar(n,false,u.avatar_url)}<div class="meta"><div class="name">${esc(n)}</div><div class="last">@${esc(u.username)}</div></div></button></li>`; }).join('')||'<li class="muted" style="padding:14px">Не найдено.</li>';
}
async function createGroup(){
  const title=$('g-title').value.trim();
  if(!title) return toast('Введи название группы');
  if(!gSel.size) return toast('Выбери хотя бы одного участника');
  $('g-create').disabled=true;
  try{
    const {data,error}=await client.rpc('create_group_conversation',{group_title:title,member_ids:[...gSel.keys()]});
    if(error) throw new Error('Создание группы: '+error.message);
    const cid=typeof data==='string'?data:(data?.id||data?.conversation_id||data);
    await loadChats();
    const chat=chats.find(c=>c.id===cid)||{id:cid,type:'group',title,participants:[],last:null};
    $('group-sheet').hidden=true; setTab('chats'); await openChat(chat);
  }catch(e){ toast(e.message||String(e)); }
  finally{ $('g-create').disabled=false; }
}
$('g-cancel').onclick=()=>$('group-sheet').hidden=true;
$('group-sheet').onclick=e=>{ if(e.target===$('group-sheet')) $('group-sheet').hidden=true; };
$('g-search').oninput=()=>{ clearTimeout(window.gTimer); window.gTimer=setTimeout(searchGroupUsers,250); };
$('g-results').onclick=e=>{ const b=e.target.closest('[data-gid]'); if(!b) return; const id=b.dataset.gid; if(gSel.has(id)) gSel.delete(id); else gSel.set(id,b.dataset.name); b.classList.toggle('on',gSel.has(id)); renderGroupSel(); };
$('g-sel').onclick=e=>{ const b=e.target.closest('[data-id]'); if(!b) return; gSel.delete(b.dataset.id); renderGroupSel(); searchGroupUsers(); };
$('g-create').onclick=createGroup;


/* ---- аватар: свой профиль ---- */
function paintMe(){
  const n=me.display_name||me.username, url=me.avatar_url||'';
  const ow=vipOf(me.username); setAv('me-av',n,'big',url,ow); setAv('tab-av',n,'tav',url,ow);
  $('me-name').innerHTML=nameHtml(n,me.username); $('me-user').textContent='@'+me.username;
  const b=$('me-bio'); b.textContent=me.bio||'Добавьте описание: Профиль → Изменить'; b.classList.toggle('empty',!me.bio);
  $('av-view').hidden=!url; $('av-remove').hidden=!url; $('av-change').textContent=url?'Изменить фото':'Добавить фото';
}
async function squareJpeg(file,size=512){
  const bmp=await createImageBitmap(file); const s=Math.min(bmp.width,bmp.height);
  const c=document.createElement('canvas'); c.width=c.height=size;
  c.getContext('2d').drawImage(bmp,(bmp.width-s)/2,(bmp.height-s)/2,s,s,0,0,size,size);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('Не удалось обработать фото')),'image/jpeg',.85));
}
const avPath=url=>{ const i=String(url||'').indexOf('/avatars/'); return i<0?null:decodeURIComponent(url.slice(i+9).split('?')[0]); };
async function setAvatar(file,pre){
  if(!file||!me) return;
  try{
    toast('Загружаю фото…');
    const blob=pre?file:await squareJpeg(file);
    const path=`${me.id}/avatar-${Date.now()}.jpg`;
    const up=await client.storage.from('avatars').upload(path,blob,{contentType:'image/jpeg',cacheControl:'31536000'});
    if(up.error) throw up.error;
    const url=client.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const {error}=await client.from('profiles').update({avatar_url:url}).eq('id',me.id);
    if(error) throw error;
    const old=avPath(me.avatar_url); me.avatar_url=url; paintMe();
    if(old) client.storage.from('avatars').remove([old]).catch(()=>{});
    toast('Фото обновлено');
  }catch(e){ toast('Фото: '+(e.message||e)); }
}
async function removeAvatar(){
  if(!me?.avatar_url) return;
  try{
    const {error}=await client.from('profiles').update({avatar_url:null}).eq('id',me.id); if(error) throw error;
    const old=avPath(me.avatar_url); me.avatar_url=null; paintMe();
    if(old) client.storage.from('avatars').remove([old]).catch(()=>{});
    toast('Фото удалено');
  }catch(e){ toast('Фото: '+(e.message||e)); }
}
$('av-file').onchange=e=>{ const f=e.target.files[0]; e.target.value=''; if(!f) return; edImage(f,{mode:'avatar',onDone:b=>setAvatar(b,true)}); };
/* ---- карточка контакта ---- */
let cardTab='media';
function openCard(){
  if(!current) return; $('card').hidden=false; cardTab='media'; renderCard();
  if(!cardPushed){ history.pushState({card:1},''); cardPushed=true; }
}
function closeCardUI(){ if(cardPushed) history.back(); else $('card').hidden=true; }
function renderCard(){
  const c=currentChat(); if(!c) return; const g=c.type==='group';
  const ow=!g?vipOf(c.otherUsername):''; setAv('card-av',c.title,'huge',g?'':(c.otherAvatar||''),ow);
  $('card-name').innerHTML=nameHtml(c.title,ow); updateRoomStatus();
  const people=(c.participants||[]).filter(x=>x.user_id!==me.id);
  $('card-info').innerHTML=g
    ? `<div class="irow"><small>Участники · ${(c.participants||[]).length}</small></div>`+(c.participants||[]).map(x=>{ const p=x.profiles||{}; const n=x.user_id===me.id?'Вы':(p.display_name||p.username||'Участник'); return `<div class="mrow">${avatar(n,false,p.avatar_url,vipOf(p.username))}<div><div>${nameHtml(n,p.username)}</div><small>@${esc(p.username||'')}</small></div></div>`; }).join('')
    : (ow==='pink'?`<div class="irow own-row pink"><div>${VB_SVG.replace('<svg','<svg class="vbi"')} Настенька ${HEART_SVG}</div><small>Особый аккаунт · не обижать</small></div>`:ow?`<div class="irow own-row"><div>${VB_SVG.replace('<svg','<svg class="vbi"')} Создатель SPHERA</div><small>Официальный аккаунт владельца</small></div>`:'')+(people[0]?.profiles?.bio?`<div class="irow"><div class="bio">${esc(people[0].profiles.bio)}</div><small>О себе</small></div>`:'')+`<div class="irow"><div>@${esc(c.otherUsername||people[0]?.profiles?.username||'')}</div><small>Имя пользователя</small></div>`+`<button type="button" class="irow nick-btn" data-nick="1"><div>Переименовать</div><small>Имя увидишь только ты</small></button>`;
  cardFlags();
  document.querySelectorAll('#card-seg button').forEach(b=>b.classList.toggle('on',b.dataset.s===cardTab));
  renderCardBody();
}
function renderCardBody(){
  const list=[...msgMap.values()].filter(m=>!m.deleted_at&&!hiddenIds.has(m.id)).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  const when=v=>new Date(v).toLocaleDateString(LC,{day:'numeric',month:'short'})+', '+time(v);
  let html='';
  if(cardTab==='media'){
    const items=list.filter(m=>(m.message_type==='image'||m.message_type==='video')&&m.media_path&&!m.media_deleted_at);
    html=items.length?`<div class="mgrid">${items.map(m=>`<button type="button" class="mthumb" data-path="${esc(m.media_path)}" data-kind="${m.message_type}" aria-label="${m.message_type==='video'?'Видео':'Фото'}"></button>`).join('')}</div><p class="cempty">Файлы хранятся 15 дней, затем удаляются.</p>`:'<p class="cempty">Фото и видео в этом чате пока нет. Файлы хранятся 15 дней.</p>';
  }
  else if(cardTab==='links'){
    const seen=new Set(), out=[];
    for(const m of list){ for(const u of (String(m.content||'').match(/https?:\/\/[^\s<>"']+/g)||[])){ if(!seen.has(u)){ seen.add(u); out.push([u,m.created_at]); } } }
    html=out.map(([u,t])=>`<a class="lrow" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><span>${esc(u)}</span><small>${when(t)}</small></a>`).join('')||'<p class="cempty">Ссылок в переписке пока нет.</p>';
  } else {
    html=list.filter(m=>m.message_type==='voice'&&m.media_path).map(m=>`<div class="vrow"><div class="vm"><button type="button" class="vplay tg" data-path="${esc(m.media_path)}" data-ms="${Number(m.media_duration_ms)||0}" aria-label="Воспроизвести">${PLAY_SVG}</button><div class="vbar"><i></i></div><span class="vdur">${fmtDur(m.media_duration_ms)}</span></div><small>${esc(nameOf(m.sender_id))} · ${when(m.created_at)}</small></div>`).join('')||'<p class="cempty">Голосовых сообщений пока нет.</p>';
  }
  $('card-body').innerHTML=html;
  $('card-body').querySelectorAll('.mthumb').forEach(loadThumb);
}
$('room-head').onclick=e=>{ if(e.target.closest('.back,.rsearch')) return; openCard(); };
$('card-back').onclick=closeCardUI;
$('card-seg').onclick=e=>{ const b=e.target.closest('[data-s]'); if(!b) return; cardTab=b.dataset.s; document.querySelectorAll('#card-seg button').forEach(x=>x.classList.toggle('on',x===b)); renderCardBody(); };
$('card-body').onclick=e=>{ const pb=e.target.closest('.vplay'); if(pb) toggleVoice(pb); const t=e.target.closest('.mthumb'); if(t) openLightbox(t.dataset.kind,t.dataset.path); };
$('card-actions').onclick=e=>{ const b=e.target.closest('[data-act]'); if(!b) return; if(b.dataset.act==='chat') closeCardUI(); else if(b.dataset.act==='call') startCall('audio'); else if(b.dataset.act==='vid') startCall('video'); else if(b.dataset.act==='report'){ const c=currentChat(); if(!c||c.type==='group'||!c.otherId) toast('В группе пожалуйтесь на конкретное сообщение: нажмите на него'); else openReport({userId:c.otherId,convId:c.id}); } else toast('Скоро будет'); };


/* ---- фото и видео ---- */
const mObs=window.IntersectionObserver?new IntersectionObserver(es=>es.forEach(en=>{ if(!en.isIntersecting) return; mObs.unobserve(en.target); loadMedia(en.target); }),{rootMargin:'600px 0px'}):null;
const lazyMedia=b=>{ if(mObs) mObs.observe(b); else loadMedia(b); };
const urlCache=new Map();
async function mediaUrl(path){
  const c=urlCache.get(path); if(c&&c.exp>Date.now()) return c.url;
  const {data,error}=await client.storage.from('media').createSignedUrl(path,3600); if(error) throw error;
  if(urlCache.size>400) urlCache.delete(urlCache.keys().next().value); urlCache.set(path,{url:data.signedUrl,exp:Date.now()+3300000}); return data.signedUrl;
}
async function loadMedia(box){
  if(box.dataset.done) return;
  if(pref('autoload','1')==='0'&&!box.dataset.manual){ box.dataset.done='1'; box.innerHTML=`<button type="button" class="mph">${box.dataset.kind==='video'?icn('video')+'Загрузить видео':icn('photo')+'Загрузить фото'}</button>`; return; }
  box.dataset.done='1';
  try{
    const url=await mediaUrl(box.dataset.path);
    box.classList.add('ok');
    if(box.classList.contains('round')){
      box.innerHTML=`<video src="${esc(url)}#t=0.1" muted loop playsinline preload="auto"></video><svg class="rr" viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="48.5"/><circle class="rp" cx="50" cy="50" r="48.5" transform="rotate(-90 50 50)"/><circle class="rt" cx="50" cy="1.5" r="2.8"/></svg><span class="rdur"><svg class="sp" viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg><b>${fmtDur(box.dataset.ms)}</b></span><i class="rpl"><svg viewBox="0 0 24 24"><path d="M8.5 5.5v13l10.5-6.5z"/></svg></i>`;
      if(rObs) rObs.observe(box); else box.querySelector('video').play().catch(()=>{});
      return;
    }
    if(box.dataset.kind==='image'){
      box.innerHTML=`<img src="${esc(url)}" alt="Фото" decoding="async">`;
      box.querySelector('img').addEventListener('load',e=>{ const im=e.target; if(im.naturalWidth&&im.naturalHeight) box.style.aspectRatio=Math.min(1.6,Math.max(.62,im.naturalWidth/im.naturalHeight)).toFixed(3); const ms=$('msgs'); if(box.closest('.m')===ms.lastElementChild) ms.scrollTop=1e9; });
    } else box.innerHTML=`<video src="${esc(url)}#t=0.1" controls playsinline preload="metadata" ${pref('autoplay','0')==='1'?'autoplay muted loop':''}></video>`;
    if(box.dataset.kind!=='image'){ const vv=box.querySelector('video'); if(vv) vv.addEventListener('loadedmetadata',()=>{ if(vv.videoWidth&&vv.videoHeight) box.style.aspectRatio=Math.min(1.6,Math.max(.62,vv.videoWidth/vv.videoHeight)).toFixed(3); }); }
  }catch(e){ box.innerHTML='<span class="muted small">Не удалось загрузить</span>'; }
}
async function loadThumb(t){
  try{
    const url=await mediaUrl(t.dataset.path);
    if(t.dataset.kind==='image') t.style.backgroundImage=`url("${url}")`;
    else t.innerHTML=`<video src="${esc(url)}#t=0.1" preload="metadata" muted playsinline></video><i class="pl"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></i>`;
  }catch(e){}
}
/* ---- просмотрщик фото и видео (0.48.12): галерея чата, свайпы, закрытие свайпом вниз, ответ ---- */
let lbList=[], lbIdx=0, lbPushed=false, lbSkip=0, lbZ={s:1,x:0,y:0};
const lbSl=new Map();
const lbItems=()=>[...msgMap.values()].filter(m=>(m.message_type==='image'||m.message_type==='video')&&m.media_path&&!m.deleted_at&&!m.media_deleted_at&&!m.once&&!(m.message_type==='video'&&Number(m.media_duration_ms)>0)&&!hiddenIds.has(m.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
const lbWhen=v=>{ const d=new Date(v), t0=new Date(), y0=new Date(Date.now()-864e5); const day=d.toDateString()===t0.toDateString()?'сегодня':d.toDateString()===y0.toDateString()?'вчера':d.toLocaleDateString(LC,{day:'numeric',month:'short'}); return day+' в '+time(v); };
async function openLightbox(kind,path){
  lbList=lbItems(); let i=lbList.findIndex(m=>m.media_path===path);
  if(i<0){ lbList=[{media_path:path,message_type:kind}]; i=0; }
  lbIdx=i; lbSl.clear(); lbZ={s:1,x:0,y:0};
  const L=$('lb'); $('lb-track').innerHTML=''; L.classList.remove('ui-off','drag'); L.style.setProperty('--o',1); L.style.opacity=''; L.style.transition=''; $('lb-menu').hidden=true; L.hidden=false;
  if(!lbPushed){ history.pushState({lb:1},''); lbPushed=true; }
  lbShow(false);
}
function lbMake(i){
  if(i<0||i>=lbList.length||lbSl.has(i)) return;
  const m=lbList[i], s=document.createElement('div'); s.className='lb-s'; s.style.left=(i*100)+'%'; s.innerHTML='<div class="lb-z"></div>';
  $('lb-track').appendChild(s); lbSl.set(i,s);
  mediaUrl(m.media_path).then(url=>{
    if(lbSl.get(i)!==s) return; const z=s.firstChild;
    if(m.message_type==='video'){ z.innerHTML=`<video src="${esc(url)}" controls playsinline preload="metadata" controlsList="nodownload noplaybackrate" disablePictureInPicture></video>`; if(i===lbIdx) z.firstChild.play().catch(()=>{}); }
    else z.innerHTML=`<img src="${esc(url)}" alt="" draggable="false" decoding="async">`;
  }).catch(()=>{ if(lbSl.get(i)===s) s.firstChild.innerHTML='<span class="muted">Не удалось загрузить</span>'; });
}
function lbShow(anim){
  const tr=$('lb-track'); tr.classList.toggle('an',!!anim); tr.style.transform=`translate3d(${-lbIdx*100}%,0,0)`;
  for(const [i,el] of [...lbSl]) if(Math.abs(i-lbIdx)>1){ el.querySelectorAll('video').forEach(v=>{ v.pause(); v.removeAttribute('src'); v.load(); }); el.remove(); lbSl.delete(i); }
  for(let d=-1;d<=1;d++) lbMake(lbIdx+d);
  lbSl.forEach((el,i)=>{ const v=el.querySelector('video'); if(i!==lbIdx){ el.firstChild.style.transform=''; if(v) v.pause(); } else if(v&&anim) v.play().catch(()=>{}); });
  lbMeta();
}
function lbMeta(){
  const m=lbList[lbIdx]||{}, real=!!m.id, n=lbList.length, sec=!!currentChat()?.secure;
  $('lb-cnt').hidden=n<2; $('lb-cnt').textContent=`${lbIdx+1} из ${n}`;
  $('lb-who').textContent=real?nameOf(m.sender_id):'Медиа'; $('lb-when').textContent=real?lbWhen(m.created_at):'';
  $('lb-cap').textContent=m.content||'';
  $('lb-reply').hidden=!real;
  $('lb-menu').querySelectorAll('[data-a]').forEach(b=>{ const a=b.dataset.a; b.hidden=(!real&&(a==='reply'||a==='chat'||a==='all'))||(sec&&(a==='save'||a==='share')); });
  const st=$('lb-strip'); st.innerHTML='';
  if(n>1) for(let i=Math.max(0,lbIdx-4);i<=Math.min(n-1,lbIdx+4);i++){ const b=document.createElement('button'); b.type='button'; b.className='lbt'+(i===lbIdx?' on':''); b.dataset.i=i; b.dataset.path=lbList[i].media_path; b.dataset.kind=lbList[i].message_type; b.setAttribute('aria-label',(i+1)+' из '+n); st.appendChild(b); loadThumb(b); }
  lbPad(); requestAnimationFrame(lbPad); setTimeout(lbPad,250);
}
function lbPad(){ const L=$('lb'); if(L.hidden) return; L.style.setProperty('--lbt',$('lb').querySelector('.lb-top').offsetHeight+'px'); L.style.setProperty('--lbb',$('lb-bot').offsetHeight+'px'); }
window.addEventListener('resize',lbPad);
function lbGo(ni){ if(ni!==lbIdx){ lbIdx=ni; lbZ={s:1,x:0,y:0}; } lbShow(true); }
function lbHide(){
  const L=$('lb'); lbSl.forEach(el=>el.querySelectorAll('video').forEach(v=>{ v.pause(); v.removeAttribute('src'); v.load(); }));
  L.hidden=true; L.style.opacity=''; L.style.transition=''; L.classList.remove('drag','ui-off'); $('lb-track').innerHTML=''; lbSl.clear(); $('lb-menu').hidden=true; lbList=[];
}
function closeLightbox(){ if($('lb').hidden) return; lbHide(); if(lbPushed){ lbPushed=false; lbSkip++; history.back(); } }
$('lb-x').onclick=closeLightbox;
$('lb-more').onclick=()=>{ $('lb-menu').hidden=!$('lb-menu').hidden; };
$('lb-strip').onclick=e=>{ const b=e.target.closest('.lbt'); if(b) lbGo(+b.dataset.i); };
$('lb-reply').onclick=()=>lbAct('reply');
$('lb-menu').onclick=e=>{ const b=e.target.closest('[data-a]'); if(!b) return; $('lb-menu').hidden=true; lbAct(b.dataset.a); };
async function lbAct(a){
  const m=lbList[lbIdx]; if(!m) return;
  if(a==='reply'){
    if(!m.id||!msgMap.has(m.id)) return;
    const mm=msgMap.get(m.id); closeLightbox(); if(!$('card').hidden) closeCardUI();
    cancelEdit(); replyTo={id:m.id}; $('reply-text').textContent=nameOf(mm.sender_id)+': '+previewOf(mm); $('reply-bar').hidden=false; setTimeout(()=>$('text').focus(),150);
  } else if(a==='chat'){
    const id=m.id; closeLightbox(); if(!$('card').hidden) closeCardUI();
    setTimeout(()=>{ const t=$('msgs').querySelector(`[data-id="${id}"]`); if(t){ t.scrollIntoView({block:'center',behavior:'smooth'}); t.classList.add('flash'); setTimeout(()=>t.classList.remove('flash'),1200); } },300);
  } else if(a==='all'){
    closeLightbox(); if($('card').hidden) openCard();
  } else if(a==='save'||a==='share'){
    try{
      toast(a==='save'?'Сохраняю…':'Готовлю…');
      const r=await fetch(await mediaUrl(m.media_path)); if(!r.ok) throw new Error('HTTP '+r.status); const blob=await r.blob();
      const ext=m.message_type==='video'?((blob.type.split('/')[1]||'mp4').replace('quicktime','mov')):'jpg', name=`SPHERA_${Date.now()}.${ext}`;
      if(a==='share'){ const f=new File([blob],name,{type:blob.type}); if(navigator.canShare&&navigator.canShare({files:[f]})) await navigator.share({files:[f]}); else toast('Поделиться файлом на этом устройстве нельзя'); }
      else { const u=URL.createObjectURL(blob), l=document.createElement('a'); l.href=u; l.download=name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(()=>URL.revokeObjectURL(u),30000); toast('Сохранено в загрузки'); }
    }catch(e){ if(e&&e.name==='AbortError') return; toast('Не получилось: '+(e.message||e)); }
  }
}
document.addEventListener('keydown',e=>{ if($('lb').hidden) return; if(e.key==='Escape') closeLightbox(); else if(e.key==='ArrowLeft'&&lbIdx>0) lbGo(lbIdx-1); else if(e.key==='ArrowRight'&&lbIdx<lbList.length-1) lbGo(lbIdx+1); });
/* жесты: свайп влево/вправо, закрытие вниз/вверх, щипок и двойной тап */
(function(){
  const st=$('lb-stage'), tr=$('lb-track'), P=new Map();
  let mode=null, sx=0, sy=0, dx=0, dy=0, t0=0, lt=0, vX=0, vY=0, pinch=null, lastTap=0, lastX=0, lastY=0, tapT=0;
  const zEl=()=>lbSl.get(lbIdx)?.firstChild;
  const applyZ=an=>{ const z=zEl(); if(!z) return; z.style.transition=an?'transform .25s':''; z.style.transform=(lbZ.s===1&&!lbZ.x&&!lbZ.y)?'':`translate3d(${lbZ.x}px,${lbZ.y}px,0) scale(${lbZ.s})`; };
  const clampZ=()=>{ const z=zEl(), im=z&&z.querySelector('img'); if(!im){ lbZ={s:1,x:0,y:0}; return; } lbZ.s=Math.max(1,Math.min(5,lbZ.s)); const mx=Math.max(0,(im.clientWidth*lbZ.s-st.clientWidth)/2), my=Math.max(0,(im.clientHeight*lbZ.s-st.clientHeight)/2); lbZ.x=Math.max(-mx,Math.min(mx,lbZ.x)); lbZ.y=Math.max(-my,Math.min(my,lbZ.y)); };
  const track=(px)=>{ tr.style.transform=`translate3d(calc(${-lbIdx*100}% + ${px}px),0,0)`; };
  const onCtl=e=>{ const v=e.target.closest&&e.target.closest('video'); if(!v) return false; return e.clientY>v.getBoundingClientRect().bottom-64; };
  st.addEventListener('pointerdown',e=>{
    if(onCtl(e)) return;
    if(e.pointerType==='mouse') st.setPointerCapture(e.pointerId);
    P.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(P.size===1){ mode=null; sx=e.clientX; sy=e.clientY; dx=dy=vX=vY=0; t0=lt=performance.now(); tr.classList.remove('an'); const s=lbSl.get(lbIdx); if(s) s.style.transition=''; }
    else if(P.size===2&&zEl()?.querySelector('img')){ const [a,b]=[...P.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y)||1,s:lbZ.s}; mode='pinch'; track(0); }
  });
  st.addEventListener('pointermove',e=>{
    const p=P.get(e.pointerId); if(!p) return; const ox=p.x, oy=p.y; p.x=e.clientX; p.y=e.clientY;
    if(mode==='pinch'){ if(P.size>=2){ const [a,b]=[...P.values()]; lbZ.s=pinch.s*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d; clampZ(); applyZ(); } return; }
    if(P.size>1||mode==='done') return;
    const now=performance.now(), f=Math.max(1,now-lt); lt=now; vX=vX*.5+(e.clientX-ox)/f*.5; vY=vY*.5+(e.clientY-oy)/f*.5;
    const mx=e.clientX-sx, my=e.clientY-sy;
    if(!mode){ if(Math.hypot(mx,my)<8) return; mode=lbZ.s>1.01?'pan':(Math.abs(mx)>Math.abs(my)?'x':'y'); }
    if(mode==='pan'){ lbZ.x+=e.clientX-ox; lbZ.y+=e.clientY-oy; clampZ(); applyZ(); }
    else if(mode==='x'){ dx=mx; const edge=(lbIdx===0&&dx>0)||(lbIdx===lbList.length-1&&dx<0); track(edge?dx/3:dx); }
    else if(mode==='y'){ dy=my; const s=lbSl.get(lbIdx); if(s) s.style.transform=`translate3d(0,${dy}px,0) scale(${1-Math.min(.25,Math.abs(dy)/1600)})`; $('lb').style.setProperty('--o',Math.max(0,1-Math.abs(dy)/420)); $('lb').classList.add('drag'); }
  });
  const up=e=>{
    const p=P.get(e.pointerId); if(!p) return; P.delete(e.pointerId);
    if(mode==='pinch'){ if(P.size<2){ if(lbZ.s<1.05){ lbZ={s:1,x:0,y:0}; applyZ(true); } const r=[...P.values()][0]; if(r){ sx=r.x; sy=r.y; mode=lbZ.s>1.01?'pan':'done'; } else mode=null; } return; }
    if(P.size) return;
    const m=mode; mode=null;
    if(m===null){ if(e.type==='pointerup'&&Math.hypot(e.clientX-sx,e.clientY-sy)<10&&performance.now()-t0<350) tap(e); return; }
    if(m==='x'){ const W=st.clientWidth||1; let ni=lbIdx; if(dx&&(Math.abs(dx)>W*.22||Math.abs(vX)>.5)){ ni=lbIdx+(dx<0?1:-1); if(ni<0||ni>=lbList.length) ni=lbIdx; } dx=0; lbGo(ni); }
    else if(m==='y'){
      const s=lbSl.get(lbIdx), L=$('lb');
      if(Math.abs(dy)>110||Math.abs(vY)>.6){ const H=st.clientHeight, dir=(dy||vY)<0?-1:1; if(s){ s.style.transition='transform .2s ease-out'; s.style.transform=`translate3d(0,${dir*H*.6}px,0) scale(.8)`; } L.style.transition='opacity .2s'; L.style.opacity='0'; setTimeout(closeLightbox,200); }
      else { if(s){ s.style.transition='transform .2s'; s.style.transform=''; } L.style.setProperty('--o',1); L.classList.remove('drag'); }
      dy=0;
    }
  };
  st.addEventListener('pointerup',up); st.addEventListener('pointercancel',up);
  function tap(e){
    if(!$('lb-menu').hidden){ $('lb-menu').hidden=true; return; }
    const now=Date.now();
    if(now-lastTap<300&&Math.hypot(e.clientX-lastX,e.clientY-lastY)<40){ lastTap=0; clearTimeout(tapT); dbl(e); return; }
    lastTap=now; lastX=e.clientX; lastY=e.clientY; clearTimeout(tapT); tapT=setTimeout(()=>$('lb').classList.toggle('ui-off'),260);
  }
  function dbl(e){
    const z=zEl(); if(!z||!z.querySelector('img')) return;
    if(lbZ.s>1.01) lbZ={s:1,x:0,y:0};
    else { const r=st.getBoundingClientRect(); lbZ.s=2.5; lbZ.x=(r.left+r.width/2-e.clientX)*1.5; lbZ.y=(r.top+r.height/2-e.clientY)*1.5; clampZ(); }
    applyZ(true);
  }
})();
async function resizeJpeg(file,max=1600){
  const bmp=await createImageBitmap(file); const k=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas'); c.width=Math.round(bmp.width*k); c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('Не удалось обработать фото')),'image/jpeg',.82));
}
async function sendMedia(file,capIn){
  if(!file||!current||!me) return;
  if(editing) return toast('Сначала закончите изменение сообщения');
  const isImg=file.type.startsWith('image/'), isVid=file.type.startsWith('video/');
  if(!isImg&&!isVid) return toast('Можно отправлять только фото и видео');
  if(isVid&&file.size>50*1024*1024) return toast('Видео больше 50 МБ. Выберите покороче.');
  const convId=current.id, caption=(capIn!=null?capIn:$('text').value).trim(), rid=replyTo?.id||null;
  $('attach').disabled=true; toast('Отправляю…');
  try{
    let blob=file, type=file.type, ext;
    if(isImg){ blob=await resizeJpeg(file); type='image/jpeg'; ext='jpg'; }
    else ext=((file.name||'').split('.').pop()||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'mp4';
    const path=`${convId}/${me.id}/${Date.now()}.${ext}`;
    const up=await client.storage.from('media').upload(path,blob,{contentType:type});
    if(up.error) throw up.error;
    const row={conversation_id:convId,sender_id:me.id,content:caption,message_type:isImg?'image':'video',media_path:path}; stampRow(row,convId,true);
    if(rid) row.reply_to_id=rid;
    const {data,error}=await client.from('messages').insert(row).select().single();
    if(error){ client.storage.from('media').remove([path]).catch(()=>{}); throw error; }
    $('text').value=''; $('text').style.height='auto'; stopTyping(); syncBtns(); saveDraft(); replyTo=null; $('reply-bar').hidden=true;
    appendMessage(data); loadChats().catch(()=>{}); toast('Отправлено');
  }catch(e){ toast('Вложение не отправлено: '+(e.message||e)); }
  finally{ $('attach').disabled=false; }
}
$('attach').onclick=()=>$('media-file').click();
/* ---- стикеры и смайлики (0.50.1) ---- */
const STK_KEY='kotak_stk';
const stkLoad=()=>{ try{ return JSON.parse(localStorage.getItem(STK_KEY)||'[]'); }catch(e){ return []; } };
const stkSave=a=>{ try{ localStorage.setItem(STK_KEY,JSON.stringify(a.slice(0,60))); return true; }catch(e){ toast('Нет места для стикера'); return false; } };
let stkShared=[];
const stkUrl=p=>client.storage.from('stickers').getPublicUrl(p).data.publicUrl;
const stkItems=()=>[...stkShared.map(s=>({k:'s'+s.id,u:stkUrl(s.path),s})),...stkLoad().map((u,i)=>({k:'l'+i,u}))];
async function stkFetch(){ const {data,error}=await client.from('stickers').select('id,user_id,path').order('id',{ascending:false}).limit(200); if(!error) stkShared=data||[]; return !error; }
async function stkPublish(cv){ try{ const blob=await new Promise(r=>cv.toBlob(r,'image/png')); const path=`${me.id}/${Date.now()}.png`; const up=await client.storage.from('stickers').upload(path,blob,{contentType:'image/png'}); if(up.error) throw up.error; const ins=await client.from('stickers').insert({path}).select().single(); if(ins.error){ client.storage.from('stickers').remove([path]).catch(()=>{}); throw ins.error; } stkShared.unshift(ins.data); return true; }catch(e){ console.warn('sticker publish',e); return false; } }
async function stkDel(k){
  if(k[0]==='l'){ const a=stkLoad(); a.splice(+k.slice(1),1); stkSave(a); return; }
  const s=stkShared.find(x=>'s'+x.id===k); if(!s) return; if(s.user_id!==me.id&&!isAdm) return toast('Удалять можно только свои стикеры');
  const {data,error}=await client.from('stickers').delete().eq('id',s.id).select(); if(error) return toast(sqlErr(error)); if(!data?.length) return toast('Нет прав удалить');
  client.storage.from('stickers').remove([s.path]).catch(()=>{}); stkShared=stkShared.filter(x=>x!==s);
}
function stkRender(d,tab){
  const list=stkItems();
  d.innerHTML=`<div class="stkp-b"><div class="stkp-t"><button type="button" data-t="s" class="${tab==='s'?'on':''}">Стикеры</button><button type="button" data-t="e" class="${tab==='e'?'on':''}">Смайлики</button><button type="button" data-t="x" class="stkp-x" aria-label="Закрыть">✕</button></div><div class="stkp-g">`+(tab==='s'
    ?`<button type="button" class="stkp-add" data-a="new">＋<span>Нарисовать</span></button><button type="button" class="stkp-add" data-a="up">🖼<span>Загрузить</span></button>`+list.map(x=>`<button type="button" class="stkp-i" data-k="${x.k}"><img decoding="async" src="${esc(x.u)}" alt="" loading="lazy"></button>`).join('')
    :BIGEMO.map(x=>`<button type="button" class="stkp-e" data-em="${x}">${x}</button>`).join(''))+`</div>${tab==='s'&&list.length?'<p class="tiny muted" style="text-align:center;margin:6px 0 2px">Удержи свой стикер, чтобы удалить</p>':''}</div>`;
}
function openStickers(tab){
  document.getElementById('stkp')?.remove(); if(!current) return;
  const d=document.createElement('div'); d.id='stkp'; d.className='stkp'; let tm=null,held=false;
  stkRender(d,tab||'s'); document.body.appendChild(d); gifChip(d);
  stkFetch().then(ok=>{ if(ok&&d.isConnected&&d.querySelector('[data-t="s"].on')) stkRender(d,'s'); });
  const close=()=>d.remove();
  d.onpointerdown=e=>{ const b=e.target.closest('.stkp-i'); if(!b) return; held=false; clearTimeout(tm); tm=setTimeout(()=>{ held=true; if(confirm('Удалить этот стикер?')){ stkDel(b.dataset.k).then(()=>stkRender(d,'s')); } },650); };
  d.onpointerup=d.onpointercancel=d.onpointermove=e=>{ if(e.type!=='pointermove'||Math.abs(e.movementX)+Math.abs(e.movementY)>4) clearTimeout(tm); };
  d.onclick=e=>{
    if(e.target===d){ close(); return; }
    const t=e.target.closest('[data-t]'); if(t){ if(t.dataset.t==='x') close(); else stkRender(d,t.dataset.t); return; }
    if(e.target.closest('[data-a="new"]')){ close(); stkEditor(); return; }
    if(e.target.closest('[data-a="up"]')){ close(); stkPick(); return; }
    const i=e.target.closest('.stkp-i'); if(i){ if(held){ held=false; return; } const u=(stkItems().find(x=>x.k===i.dataset.k)||{}).u; close(); if(u) sendSticker(u); return; }
    const em=e.target.closest('[data-em]'); if(em){ const t2=$('text'); t2.value+=em.dataset.em; t2.dispatchEvent(new Event('input',{bubbles:true})); syncBtns(); }
  };
}
async function sendSticker(url){
  if(!current||!me) return; if(editing) return toast('Сначала закончите изменение сообщения');
  const convId=current.id, rid=replyTo?.id||null;
  try{
    const blob=await (await fetch(url)).blob(); const path=`${convId}/${me.id}/${Date.now()}.png`;
    const up=await client.storage.from('media').upload(path,blob,{contentType:'image/png'}); if(up.error) throw up.error;
    const row={conversation_id:convId,sender_id:me.id,content:'[[stk]]',message_type:'image',media_path:path}; stampRow(row,convId,false); if(rid) row.reply_to_id=rid;
    const {data,error}=await client.from('messages').insert(row).select().single();
    if(error){ client.storage.from('media').remove([path]).catch(()=>{}); throw error; }
    replyTo=null; $('reply-bar').hidden=true; appendMessage(data); loadChats().catch(()=>{});
  }catch(e){ toast('Стикер не отправлен: '+(e.message||e)); }
}
function stkPick(){
  const i=document.createElement('input'); i.type='file'; i.accept='image/png,image/webp,image/jpeg'; i.style.display='none'; document.body.appendChild(i);
  i.onchange=()=>{ const f=i.files[0]; i.remove(); if(!f) return; const u=URL.createObjectURL(f), im=new Image();
    im.onload=()=>{ stkEditor(im); URL.revokeObjectURL(u); }; im.onerror=()=>{ URL.revokeObjectURL(u); toast('Не удалось открыть картинку'); }; im.src=u; };
  i.click();
}
function stkEditor(img){
  document.getElementById('stke')?.remove();
  const cols=['#ffffff','#111111','#ff3b30','#ff9500','#ffcc00','#34c759','#00c7be','#168bff','#af52de','#ff2d92','#8e5a3c'];
  const d=document.createElement('div'); d.id='stke'; d.className='stke';
  d.innerHTML=`<div class="stke-top"><button type="button" data-a="x" aria-label="Закрыть">✕</button><b>${img?'Свой стикер':'Новый стикер'}</b><button type="button" data-a="ok" class="pri">Готово</button></div><div class="stke-cv"><canvas width="512" height="512"></canvas></div><div class="stke-tools"><div class="stke-cols">${cols.map((c,i)=>`<button type="button" data-c="${c}" style="background:${c}" class="${i===2?'on':''}" aria-label="Цвет"></button>`).join('')}</div><div class="stke-row"><button type="button" data-a="pen" class="on">Кисть</button><button type="button" data-a="er">Ластик</button><button type="button" data-a="undo">Отмена</button><button type="button" data-a="clr">Очистить</button></div><input type="range" min="3" max="48" value="12" aria-label="Толщина"></div>`;
  document.body.appendChild(d);
  const cv=d.querySelector('canvas'), ctx=cv.getContext('2d'); ctx.lineCap='round'; ctx.lineJoin='round';
  if(img){ const k=Math.min(512/img.width,512/img.height),w=img.width*k,h=img.height*k; ctx.imageSmoothingQuality='high'; ctx.drawImage(img,(512-w)/2,(512-h)/2,w,h); }
  let col=cols[2], er=false, sz=12, dr=false, lx=0, ly=0; const hist=[];
  const pos=e=>{ const r=cv.getBoundingClientRect(); return [(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]; };
  const seg=(a,b,c,e2)=>{ ctx.globalCompositeOperation=er?'destination-out':'source-over'; ctx.strokeStyle=col; ctx.fillStyle=col; ctx.lineWidth=sz*1.5; ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(c,e2); ctx.stroke(); if(a===c&&b===e2){ ctx.beginPath(); ctx.arc(a,b,sz*.75,0,6.3); ctx.fill(); } };
  cv.onpointerdown=e=>{ e.preventDefault(); try{ cv.setPointerCapture(e.pointerId); }catch(_){} hist.push(ctx.getImageData(0,0,512,512)); if(hist.length>25) hist.shift(); dr=true; [lx,ly]=pos(e); seg(lx,ly,lx,ly); };
  cv.onpointermove=e=>{ if(!dr) return; e.preventDefault(); const ev=e.getCoalescedEvents?e.getCoalescedEvents():[e]; for(const q of (ev.length?ev:[e])){ const [x,y]=pos(q); seg(lx,ly,x,y); lx=x; ly=y; } };
  cv.onpointerup=cv.onpointercancel=()=>{ dr=false; };
  d.querySelector('input').oninput=e=>{ sz=+e.target.value; };
  const save=()=>{
    const im=ctx.getImageData(0,0,512,512).data; let x0=512,y0=512,x1=-1,y1=-1;
    for(let y=0;y<512;y++) for(let x=0;x<512;x++) if(im[(y*512+x)*4+3]>8){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
    if(x1<0) return toast('Нарисуй что-нибудь');
    const w=x1-x0+1,h=y1-y0+1,S=384,pad=14,k=Math.min((S-pad*2)/w,(S-pad*2)/h), o=document.createElement('canvas'); o.width=o.height=S; const oc=o.getContext('2d');
    oc.imageSmoothingQuality='high'; oc.drawImage(cv,x0,y0,w,h,(S-w*k)/2,(S-h*k)/2,w*k,h*k);
    stkPublish(o).then(ok=>{ if(!ok){ const a=stkLoad(); a.unshift(o.toDataURL('image/png')); if(!stkSave(a)) return; toast('Сохранён только у тебя: выполни SQL 0.50.2'); } else toast('Стикер доступен всем'); d.remove(); openStickers('s'); });
  };
  d.onclick=e=>{
    const c=e.target.closest('[data-c]'); if(c){ col=c.dataset.c; er=false; d.querySelectorAll('[data-c]').forEach(b=>b.classList.toggle('on',b===c)); d.querySelector('[data-a="pen"]').classList.add('on'); d.querySelector('[data-a="er"]').classList.remove('on'); return; }
    const a=e.target.closest('[data-a]'); if(!a) return; const k=a.dataset.a;
    if(k==='x'){ if(hist.length&&!confirm('Закрыть без сохранения?')) return; d.remove(); }
    else if(k==='ok') save();
    else if(k==='pen'||k==='er'){ er=k==='er'; d.querySelector('[data-a="pen"]').classList.toggle('on',!er); d.querySelector('[data-a="er"]').classList.toggle('on',er); }
    else if(k==='undo'){ const h=hist.pop(); if(h){ ctx.globalCompositeOperation='source-over'; ctx.putImageData(h,0,0); } }
    else if(k==='clr'){ hist.push(ctx.getImageData(0,0,512,512)); ctx.clearRect(0,0,512,512); }
  };
}
$('stk-btn').onclick=()=>openStickers('s');

function mediaPreview(f){
  if(!f) return;
  const isV=f.type.startsWith('video/'); if(!isV&&!f.type.startsWith('image/')) return toast('Можно отправлять только фото и видео');
  document.getElementById('mpv')?.remove();
  const u=URL.createObjectURL(f), d=document.createElement('div'); d.id='mpv'; d.className='own-ov';
  d.innerHTML=`<div class="own-card stn-card" role="dialog"><div class="mpv-m">${isV?`<video src="${u}" controls playsinline muted></video>`:`<img decoding="async" src="${u}" alt="">`}</div><textarea id="mpv-cap" maxlength="1000" rows="2" placeholder="Добавить подпись…"></textarea><button type="button" class="own-btn pri" data-n="go">Отправить</button><button type="button" class="own-btn" data-n="x">Отмена</button></div>`;
  const close=()=>{ URL.revokeObjectURL(u); d.remove(); };
  d.onclick=e=>{ const a=e.target.closest('[data-n]'); if(a?.dataset.n==='go'){ const c=$('mpv-cap').value; close(); sendMedia(f,c); } else if(a?.dataset.n==='x'||e.target===d) close(); };
  document.body.appendChild(d); $('mpv-cap').value=$('text').value; setTimeout(()=>$('mpv-cap').focus(),50);
}
$('media-file').onchange=e=>{ const f=e.target.files[0]; e.target.value=''; mediaPreview(f); };

/* автоудаление файлов старше 15 дней */

async function clearMyFiles(btn){
  if(!confirm('Удалить все файлы, которые ты отправил (фото, видео, голосовые, файлы)? Они пропадут и у собеседников. Это нельзя отменить.')) return;
  btn.disabled=true; const t0=btn.textContent; btn.textContent='Удаляю…';
  try{
    let rows=null; const r1=await client.rpc('clear_my_media');
    if(!r1.error) rows=(r1.data||[]).map(x=>({path:x.path,mtype:x.mtype}));
    else{ const {data,error}=await client.from('messages').select('message_type,media_path').eq('sender_id',me.id).is('media_deleted_at',null).not('media_path','is',null).limit(1000); if(error) throw error; rows=(data||[]).map(x=>({path:x.media_path,mtype:x.message_type})); }
    if(!rows.length){ toast('Файлов нет'); return; }
    const m=rows.filter(x=>x.mtype!=='voice').map(x=>x.path), v=rows.filter(x=>x.mtype==='voice').map(x=>x.path), done=[];
    if(m.length){ const r=await client.storage.from('media').remove(m); if(r.error) throw r.error; done.push(...(r.data||[]).map(f=>f.name)); }
    if(v.length){ const r=await client.storage.from('voice').remove(v); if(r.error) throw r.error; done.push(...(r.data||[]).map(f=>f.name)); }
    if(r1.error&&done.length) await client.rpc('media_mark_expired',{paths:done}).catch(()=>{});
    toast('Удалено файлов: '+rows.length); if(current) loadMessages().catch(()=>{}); loadChats().catch(()=>{});
  }catch(e){ toast('Не удалось очистить: '+(e.message||e)); }
  finally{ btn.disabled=false; btn.textContent=t0; if(curPage==='files') renderPage(); }
}
let lastClean=0;
async function cleanupMedia(){
  if(!me||Date.now()-lastClean<3600000) return; lastClean=Date.now();
  try{
    const {data:paths,error}=await client.rpc('media_to_expire'); if(error||!paths?.length) return;
    const {data:rm,error:e2}=await client.storage.from('media').remove(paths); if(e2) return;
    const done=(rm||[]).map(f=>f.name); if(!done.length) return;
    await client.rpc('media_mark_expired',{paths:done});
    if(current) loadMessages().catch(()=>{}); loadChats().catch(()=>{});
  }catch(e){ console.warn('cleanup',e); }
}


/* ---- звонки (WebRTC, сигналы через Supabase Realtime) ---- */

/* ---- v0.47: история звонков, запись звонка в чате, смена темы, «как видят меня» ---- */
const CALL_RE=/^\[\[call:(audio|video):(\w+):(\d+)\]\]$/;
const durTxt=s=>s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'):Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
function callInfo(m){ const x=CALL_RE.exec(String((m&&m.content)||'')); if(!x||!me) return null; const mine=m.sender_id===me.id, kind=x[1], st=x[2], s=+x[3], v=kind==='video';
  let label, miss=false;
  if(st==='ok') label=(mine?'Исходящий':'Входящий')+(v?' видеозвонок':' звонок');
  else if(mine) label=({declined:'Отклонён',busy:'Занято',unreach:'Недоступен',cancel:'Отменён',failed:'Не соединился'})[st]||'Нет ответа';
  else { label=v?'Пропущенный видеозвонок':'Пропущенный звонок'; miss=true; }
  return {kind,st,s,mine,label,miss,dur:st==='ok'?durTxt(s):''}; }
const callPrev=m=>{ const i=callInfo(m); return i?i.label+(i.dur?', '+i.dur:''):null; };
const callHtml=i=>`<div class="callm${i.miss?' miss':''}"><span class="cic">${icn(i.kind==='video'?'video':'phone')}</span><span><b>${i.label}</b><small>${i.mine?'↗':'↙'}${i.dur?' '+i.dur:''}</small></span></div>`;
async function logCall(c,reason){ try{
  const conv=chats.find(x=>x.type==='direct'&&x.otherId===c.peerId); if(!conv) return;
  let st,s=0; if(c.t0){ st='ok'; s=Math.max(0,Math.round((Date.now()-c.t0)/1000)); } else st=({declined:'declined',busy:'busy',unreach:'unreach',failed:'failed',hangup:'cancel'})[reason]||'noanswer';
  const row={conversation_id:conv.id,sender_id:me.id,content:`[[call:${c.kind}:${st}:${s}]]`,message_type:'text'}; stampRow(row,conv.id);
  const {data}=await client.from('messages').insert(row).select().single();
  if(data){ if(current?.id===conv.id) appendMessage(data); loadChats().catch(()=>{}); } }catch(e){} }
async function openCalls(){
  openPage($('cpage')); const b=$('cp-body'); b.innerHTML='<p class="muted" style="padding:20px 6px">Загрузка…</p>';
  const {data,error}=await client.from('messages').select('id,conversation_id,sender_id,content,created_at,deleted_at').like('content','[[call:%').is('deleted_at',null).order('created_at',{ascending:false}).limit(150);
  if(error){ b.innerHTML='<p class="muted" style="padding:20px 6px">Не удалось загрузить: '+esc(error.message)+'</p>'; return; }
  const rows=(data||[]).map(m=>({m,i:callInfo(m),c:chats.find(x=>x.id===m.conversation_id)})).filter(r=>r.i&&r.c);
  if(!rows.length){ b.innerHTML='<div class="cp-empty">'+icn('phone')+'<b>Звонков пока нет</b><span>Здесь будут все ваши звонки с длительностью</span></div>'; return; }
  const tot=rows.reduce((a,r)=>a+(r.i.s||0),0), ok=rows.filter(r=>r.i.st==='ok').length, miss=rows.filter(r=>r.i.miss).length;
  const day=t=>{ const d=new Date(t), n=new Date(); return d.toDateString()===n.toDateString()?'Сегодня':new Date(n-864e5).toDateString()===d.toDateString()?'Вчера':d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}); };
  b.innerHTML=`<div class="cp-sum"><div><b>${rows.length}</b><small>всего</small></div><div><b>${ok}</b><small>состоялось</small></div><div><b>${miss}</b><small>пропущено</small></div><div><b>${durTxt(tot)}</b><small>в разговоре</small></div></div>`
   +rows.map(({m,i,c})=>`<button type="button" class="cp-row${i.miss?' miss':''}" data-cc="${esc(c.id)}">${avatar(c.title,false,c.otherAvatar||'')}<span class="meta"><b>${esc(c.title)}</b><small><span class="ar">${i.mine?'↗':'↙'}</span> ${i.label}${i.dur?' · '+i.dur:''}</small></span><span class="when">${day(m.created_at)}<br>${time(m.created_at)}</span></button>`).join('');
}
function paintTheme(){ const b=$('h-theme'); if(!b) return; const lt=pref('theme','dark')==='light';
  b.innerHTML=lt?'<svg viewBox="0 0 24 24"><path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/></svg>':'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/></svg>'; b.setAttribute('aria-label',lt?'Тёмная тема':'Светлая тема'); }
function openProfilePreview(){ if(!me) return; document.getElementById('pvw')?.remove();
  const ow=vipOf(me.username), n=me.display_name||me.username, d=document.createElement('div'); d.id='pvw'; d.className='pvw';
  d.innerHTML=`<div class="pvw-card"><button type="button" class="pvw-x" aria-label="Закрыть">${icn('close')}</button><small class="pvw-h">Так видят ваш профиль другие</small>${avatar(n,true,me.avatar_url||'',ow).replace('class="avatar','class="avatar huge')}<h3>${nameHtml(n,ow)}</h3><p class="muted">@${esc(me.username)}</p><p class="pst"><span class="dot-s"></span>В сети</p><p class="pvw-bio${me.bio?'':' empty'}">${me.bio?esc(me.bio):'Описание не добавлено'}</p></div>`;
  d.onclick=e=>{ if(e.target===d||e.target.closest('.pvw-x')) d.remove(); }; document.body.appendChild(d); }
let call=null, callIn=null; const callOut=new Map(); const endedCalls=new Set(); let nativeCall=null;
async function pushCall(type,extra){ try{ const {data}=await client.functions.invoke('super-service',{body:{type,...extra}}); return data?.sent||0; }catch(e){ return 0; } }
function ackWatch(id){ if(!call||call.id!==id) return; call.ackTimer=setTimeout(()=>{ if(!call||call.id!==id||call.ack) return; if(call.pushed&&!call.late){ call.late=true; return ackWatch(id); } endCall('unreach',true); },call.pushed&&!call.late?10000:(call.late?22000:10000)); }
function startCalls(){
  if(callIn||!me) return;
  callIn=client.channel('call-'+me.id,{config:{broadcast:{self:false}}}).on('broadcast',{event:'sig'},({payload})=>onSignal(payload)).subscribe();
}
async function stopCalls(){
  if(callIn){ await client.removeChannel(callIn); callIn=null; }
  for(const ch of callOut.values()) client.removeChannel(ch); callOut.clear();
}
async function sendSig(toId,payload){
  let ch=callOut.get(toId);
  if(!ch){
    ch=client.channel('call-'+toId,{config:{broadcast:{self:false}}}); callOut.set(toId,ch);
    await new Promise(res=>{ const t=setTimeout(res,5000); ch.subscribe(st=>{ if(st==='SUBSCRIBED'){ clearTimeout(t); res(); } }); });
  }
  try{ await ch.send({type:'broadcast',event:'sig',payload:{...payload,from:me.id}}); }catch(e){ console.warn('sig',e); }
}
let ringCtx=null, ringT=null;
function tone(on){
  clearInterval(ringT); ringT=null; if(!on) return;
  try{
    ringCtx=ringCtx||new (window.AudioContext||window.webkitAudioContext)();
    const rt=sndSel(SND_RING,'snd_ring');
    const beep=()=>{ if(!call) return; if(call.role==='in'){ playSeq(rt.s); if(navigator.vibrate) navigator.vibrate(300); return; } const o=ringCtx.createOscillator(), g=ringCtx.createGain(); o.frequency.value=440; g.gain.value=.07; o.connect(g); g.connect(ringCtx.destination); o.start(); o.stop(ringCtx.currentTime+.35); };
    beep(); ringT=setInterval(beep,call.role==='in'?rt.gap:1600);
  }catch(e){}
}
const callStatus=t=>{ $('call-status').textContent=t; };
function showCall(){
  const el=$('call'); el.hidden=false; el.classList.remove('hasv');
  setAv('call-av',call.name,'huge',call.avatar||''); $('call-name').textContent=call.name;
  renderCallBtns();
}
function renderCallBtns(){
  const inc=call&&call.role==='in'&&call.state==='ringing';
  $('c-acc').hidden=!inc; $('c-mic').hidden=inc; $('c-cam').hidden=inc||call.kind!=='video';
  $('call').classList.toggle('video',call.kind==='video');
}
function sendIce(c){ if(!call) return; if(call.ready) sendSig(call.peerId,{type:'ice',cid:call.id,cand:c}); else call.q.push(c); }
function flushIce(){ if(!call) return; call.ready=true; call.q.splice(0).forEach(c=>sendSig(call.peerId,{type:'ice',cid:call.id,cand:c})); }
async function setupMedia(){
  try{
    call.local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:call.kind==='video'?{facingMode:'user',width:{ideal:640},height:{ideal:480}}:false});
  }catch(e){ throw new Error('Нет доступа к микрофону'+(call.kind==='video'?' или камере':'')+'. Разреши его для сайта в настройках браузера.'); }
  $('call-local').srcObject=call.local;
  try{ call.wake=await navigator.wakeLock?.request('screen'); }catch(e){}
}
function makePc(){
  const pc=new RTCPeerConnection({iceServers:cfg.ICE_SERVERS||[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]});
  call.pc=pc; call.local.getTracks().forEach(t=>pc.addTrack(t,call.local));
  pc.onicecandidate=e=>{ if(e.candidate) sendIce(e.candidate.toJSON()); };
  pc.ontrack=e=>{ const v=$('call-remote'); v.srcObject=e.streams[0]; v.play?.().catch(()=>{}); if(call?.kind==='video') $('call').classList.add('hasv'); };
  pc.onconnectionstatechange=()=>{
    if(!call||call.pc!==pc) return; const st=pc.connectionState;
    if(st==='connected'){ clearTimeout(call.dropT); onConnected(); }
    else if(st==='failed') endCall('failed',true);
    else if(st==='disconnected'){ clearTimeout(call.dropT); call.dropT=setTimeout(()=>{ if(call&&call.pc===pc&&pc.connectionState!=='connected') endCall('failed',true); },8000); }
  };
}
function onConnected(){
  if(!call||call.state==='connected') return; call.state='connected'; tone(false); clearTimeout(call.timeout); clearTimeout(call.ackTimer);
  call.t0=Date.now(); call.tick=setInterval(()=>{ const s=Math.floor((Date.now()-call.t0)/1000); callStatus(Math.floor(s/60)+':'+String(s%60).padStart(2,'0')); },500); callStatus('0:00');
}
async function startCall(kind){
  const c=currentChat(); if(!c) return;
  if(c.type!=='direct'||!c.otherId) return toast('Звонки пока доступны только в личных чатах');
  if(call) return toast('Звонок уже идёт');
  if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia) return toast('Звонки не поддерживаются в этом браузере');
  call={id:crypto.randomUUID(),peerId:c.otherId,kind,role:'out',name:c.title,avatar:c.otherAvatar||'',q:[],buf:[],state:'calling'};
  showCall(); callStatus('Соединяю…');
  try{
    await setupMedia(); makePc();
    const offer=await call.pc.createOffer(); await call.pc.setLocalDescription(offer);
    const inv={type:'invite',cid:call.id,kind,sdp:{type:offer.type,sdp:offer.sdp},name:me.display_name||me.username,avatar:me.avatar_url||''};
    await sendSig(call.peerId,inv);
    flushIce();
    const id=call.id;
    pushCall('call',{to:call.peerId,cid:id,kind}).then(n=>{ if(call&&call.id===id&&n>0) call.pushed=true; });
    const iv=setInterval(()=>{ if(!call||call.id!==id||call.ack||call.state!=='calling') return clearInterval(iv); sendSig(call.peerId,inv); },2500); call.reinv=iv;
    ackWatch(id);
    call.timeout=setTimeout(()=>{ if(call&&call.id===id&&call.state!=='connected') endCall('noanswer',true); },50000);
  }catch(e){ endCall('error',false,e); }
}
async function acceptCall(){
  if(!call||call.role!=='in'||call.state!=='ringing') return;
  clearTimeout(call.timeout); tone(false); call.state='connecting'; callStatus('Соединяю…'); renderCallBtns(); closeCallNote();
  try{
    await setupMedia(); makePc();
    await call.pc.setRemoteDescription(call.offer);
    for(const c of call.buf.splice(0)) await call.pc.addIceCandidate(c).catch(()=>{});
    const ans=await call.pc.createAnswer(); await call.pc.setLocalDescription(ans);
    await sendSig(call.peerId,{type:'accept',cid:call.id,sdp:{type:ans.type,sdp:ans.sdp}});
    flushIce();
    const id=call.id; call.timeout=setTimeout(()=>{ if(call&&call.id===id&&call.state!=='connected') endCall('failed',true); },25000);
  }catch(e){ endCall('error',true,e); }
}
function closeCallNote(){ navigator.serviceWorker?.ready.then(r=>r.getNotifications({tag:'kotak-call'}).then(l=>l.forEach(n=>n.close()))).catch(()=>{}); }
const isContact=id=>chats.some(c=>c.type==='direct'&&c.otherId===id);
async function knownCaller(id){ if(typeof id!=='string') return false; if(isContact(id)) return true; try{ await loadChats(); }catch(e){} return isContact(id); }
async function onSignal(p){
  if(!p||!me) return;
  if(p.type==='invite'){
    if(!(await knownCaller(p.from))) return;
    if(call&&call.id===p.cid) return; if(endedCalls.has(p.cid)) return;
    if(call){ sendSig(p.from,{type:'busy',cid:p.cid}); return; }
    call={id:p.cid,peerId:p.from,kind:p.kind==='video'?'video':'audio',role:'in',name:p.name||'Звонок',avatar:p.avatar||'',offer:p.sdp,q:[],buf:[],state:'ringing'};
    showCall(); callStatus(call.kind==='video'?'Входящий видеозвонок':'Входящий звонок'); tone(true);
    sendSig(p.from,{type:'ringing',cid:p.cid});
    const id=call.id; call.timeout=setTimeout(()=>{ if(call&&call.id===id&&call.state==='ringing') endCall('missed',true); },45000);
    if(nativeCall&&nativeCall.cid===p.cid){ const nc=nativeCall; nativeCall=null; if(nc.action==='accept') setTimeout(acceptCall,50); else if(nc.action==='decline') endCall('declined',true); }
    if(!IS_NATIVE&&document.hidden&&'Notification' in window&&Notification.permission==='granted') navigator.serviceWorker?.ready.then(r=>r.showNotification('Входящий звонок',{body:call?.name||'',tag:'kotak-call',icon:'icon-192.png',requireInteraction:true})).catch(()=>{});
    return;
  }
  if(!call||p.cid!==call.id||p.from!==call.peerId) return;
  if(p.type==='ringing'){ call.ack=true; clearTimeout(call.ackTimer); callStatus('Вызов…'); tone(true); }
  else if(p.type==='accept'&&call.role==='out'&&call.state==='calling'){
    call.state='connecting'; tone(false); callStatus('Соединяю…');
    try{ await call.pc.setRemoteDescription(p.sdp); for(const c of call.buf.splice(0)) await call.pc.addIceCandidate(c).catch(()=>{}); }catch(e){ endCall('error',true,e); }
  }
  else if(p.type==='ice'){ if(call.pc&&call.pc.remoteDescription) call.pc.addIceCandidate(p.cand).catch(()=>{}); else call.buf.push(p.cand); }
  else if(p.type==='busy') endCall('busy',false);
  else if(p.type==='end') endCall(p.reason==='declined'?'declined':p.reason==='missed'?'missed_in':'remote',false);
}
function endCall(reason,notify,err){
  const c=call; if(!c) return; call=null; endedCalls.add(c.id); clearInterval(c.reinv);
  if(c.role==='out'&&reason!=='error') logCall(c,reason);
  if(c.role==='out'&&c.state==='calling') pushCall('call_end',{to:c.peerId,cid:c.id});
  if(notify) sendSig(c.peerId,{type:'end',cid:c.id,reason:reason==='declined'?'declined':reason==='missed'?'missed':'hangup'});
  tone(false); clearTimeout(c.timeout); clearTimeout(c.ackTimer); clearTimeout(c.dropT); clearInterval(c.tick);
  try{ c.pc?.close(); }catch(e){} c.local?.getTracks().forEach(t=>t.stop()); try{ c.wake?.release(); }catch(e){}
  $('call-remote').srcObject=null; $('call-local').srcObject=null; $('call').hidden=true; $('c-mic').classList.remove('off'); $('c-cam').classList.remove('off'); closeCallNote();
  const msg={remote:'Звонок завершён',declined:'Абонент отклонил звонок',busy:'Абонент занят',unreach:'Абонент недоступен: приложение у него закрыто',noanswer:'Нет ответа',missed:'Звонок пропущен',missed_in:'Звонок не был принят',failed:'Не удалось соединиться. Возможно, сеть не поддерживает прямое соединение.',error:err?(err.message||String(err)):'Ошибка звонка'}[reason];
  if(msg) toast(msg);
}
$('c-end').onclick=()=>{ if(!call) return; endCall(call.role==='in'&&call.state==='ringing'?'declined':'hangup',true); };
$('c-acc').onclick=acceptCall;
$('c-mic').onclick=()=>{ const t=call?.local?.getAudioTracks()[0]; if(!t) return; t.enabled=!t.enabled; $('c-mic').classList.toggle('off',!t.enabled); };
$('c-cam').onclick=()=>{ const t=call?.local?.getVideoTracks()[0]; if(!t) return; t.enabled=!t.enabled; $('c-cam').classList.toggle('off',!t.enabled); };


// ---- v29: окно «скачай приложение» (сайт) и приветствие после установки (APK) ----
const TG_URL='https://t.me/kotak_app', APK_URL='https://t.me/kotak_app/3';
function appPromo(mode){
  if(document.getElementById('promo')) return;
  const web=mode==='web';
  const h=document.createElement('div'); h.id='promo'; h.className='promo'; h.setAttribute('role','dialog'); h.setAttribute('aria-modal','true');
  const body=web
    ?`<h2>Официальное приложение SPHERA</h2><p>Для получения уведомлений нужно скачать официальное приложение SPHERA.</p><p class="sub">Звонки и сообщения будут приходить, даже когда приложение закрыто.</p>`
     +(isIOS?`<p class="sub">Приложение пока доступно только для Android.</p>`:'')
    :`<h2>Добро пожаловать в SPHERA</h2><p>Чтобы не пропускать сообщения и звонки, включите уведомления:</p><ol class="steps"><li>Откройте «Настройки» → «Уведомления»</li><li>Нажмите «Получать уведомления» и разрешите доступ</li></ol>`;
  const btns=web
    ?(isIOS?'':`<button type="button" class="pbtn main" data-p="apk">Скачать для Android</button>`)+`<button type="button" class="pbtn ghost" data-p="tg">Наш Telegram-канал</button><button type="button" class="pbtn link" data-p="close">Позже</button>`
    :`<button type="button" class="pbtn main" data-p="settings">Открыть настройки</button><button type="button" class="pbtn ghost" data-p="tg">Подписаться на канал новостей</button><button type="button" class="pbtn link" data-p="close">Позже</button>`;
  h.innerHTML=`<div class="pcard"><img decoding="async" src="logo-mark.png" alt="" width="84" height="81">${body}<div class="pbtns">${btns}</div></div>`;
  const close=()=>{ h.classList.add('out'); setTimeout(()=>h.remove(),200); };
  h.onclick=e=>{
    if(e.target===h) return close();
    const b=e.target.closest('[data-p]'); if(!b) return; const k=b.dataset.p;
    if(k==='apk') window.open(APK_URL,'_blank','noopener');
    else if(k==='tg') window.open(TG_URL,'_blank','noopener');
    else if(k==='settings'){ close(); try{ openSettings('notif'); }catch(err){} }
    else close();
    if(!web&&(k==='settings'||k==='close')) setPref('onb','1');
    if(web&&k==='close') { try{ localStorage.setItem('kotak_gate',String(Date.now())); }catch(err){} }
  };
  document.body.appendChild(h);
}
function promoCheck(){
  try{
    if(!me||document.getElementById('promo')||!$('boot').hidden) return;
    if(IS_NATIVE){ if(!pushOn&&pref('onb','0')!=='1') appPromo('native'); return; }
    const t=Number(localStorage.getItem('kotak_gate')||0);
    if(Date.now()-t>3*864e5) appPromo('web');
  }catch(e){}
}

// ---- v31: жалобы, пересылка, закрепы, архив, удаление чата ----
let pinList=[], pinIdx=0, pinsOk=true;
let pinnedId=null, lpT=null, lpHit=false, chatTarget=null, fwdMsg=null, repCtx=null;
const NEED_SQL='Выполни SQL v31 в Supabase (kotak-sql-v31.sql)';
const sqlErr=e=>/function|column|relation|schema cache|does not exist/i.test(e?.message||'')?NEED_SQL:(e?.message||String(e));
// закреплённое сообщение
const isPinned=id=>pinList.includes(String(id));
async function loadPins(chat){
  if(!chat) return; const cid=chat.id;
  try{ const {data,error}=await client.from('message_pins').select('message_id').eq('conversation_id',String(cid)).order('created_at',{ascending:true}); if(error) throw error;
    if(current?.id!==cid) return; pinsOk=true; pinList=(data||[]).map(x=>String(x.message_id));
    if(!pinList.length&&pinnedId) pinList=[String(pinnedId)]; pinIdx=Math.max(0,pinList.length-1); renderPinBar();
  }catch(e){ pinsOk=false; pinList=pinnedId?[String(pinnedId)]:[]; pinIdx=0; renderPinBar(); }
}
async function renderPinBar(){
  const bar=$('pin-bar'); if(!current||!pinList.length){ pinnedId=null; bar.hidden=true; return; }
  if(pinIdx<0||pinIdx>=pinList.length) pinIdx=pinList.length-1;
  const id=pinList[pinIdx]; pinnedId=id; let m=msgMap.get(id)||msgMap.get(Number(id));
  if(!m){ try{ const {data}=await client.from('messages').select('*').eq('id',id).maybeSingle(); m=data; }catch(e){} }
  if(id!==pinnedId) return; if(!m||m.deleted_at){ bar.hidden=true; return; }
  const n=pinList.length, seg=n>1?`<span class="pin-seg">${pinList.map((_,k)=>`<i class="${k===pinIdx?'on':''}"></i>`).join('')}</span>`:'';
  bar.innerHTML=`${seg}<span class="pin-ic">${icn('pin')}</span><div class="pin-t" data-pg="1"><b>Закреплённое сообщение${n>1?' #'+(pinIdx+1):''}</b><span>${esc(previewOf(m))}</span></div><button type="button" id="pin-x" aria-label="Открепить">×</button>`; bar.hidden=false;
}
async function pinToggle(msgId,val){
  if(!current) return; const id=String(msgId), cid=String(current.id);
  if(pinsOk){
    const r=val?await client.from('message_pins').upsert({conversation_id:cid,message_id:id}):await client.from('message_pins').delete().eq('conversation_id',cid).eq('message_id',id);
    if(r.error){ if(/relation|schema cache|does not exist/i.test(r.error.message||'')) pinsOk=false; else return toast(sqlErr(r.error)); }
    else{ pinList=pinList.filter(x=>x!==id); if(val) pinList.push(id); pinIdx=val?pinList.length-1:Math.min(pinIdx,pinList.length-1); client.rpc('pin_message',{conv:cid,msg:id,val}).then(()=>{},()=>{}); const c=chats.find(x=>x.id===current.id); if(c) c.pinnedMsgId=pinList[pinList.length-1]||null; renderPinBar(); toast(val?'Сообщение закреплено':'Сообщение откреплено'); return; }
  }
  const {error}=await client.rpc('pin_message',{conv:cid,msg:id,val}); if(error) return toast(sqlErr(error));
  pinList=val?[id]:[]; pinIdx=0; const c=chats.find(x=>x.id===current.id); if(c) c.pinnedMsgId=val?id:null; renderPinBar(); toast(val?'Сообщение закреплено':'Сообщение откреплено');
}
$('pin-bar').onclick=e=>{
  if(e.target.closest('#pin-x')){ if(pinnedId) pinToggle(pinnedId,false); return; }
  if(!pinnedId) return; const t=$('msgs').querySelector(`[data-id="${pinnedId}"]`); if(pinList.length>1){ const nx=(pinIdx-1+pinList.length)%pinList.length; setTimeout(()=>{ pinIdx=nx; renderPinBar(); },350); }
  if(t){ t.scrollIntoView({block:'center',behavior:'smooth'}); t.classList.add('flash'); setTimeout(()=>t.classList.remove('flash'),1200); } else toast('Сообщение выше в истории');
};
$('act-pin').onclick=()=>{ const id=target?.id; $('sheet').hidden=true; if(!id) return; pinToggle(id,!isPinned(id)); };
// пересылка (пока только текст)
$('act-fwd').onclick=()=>{
  const m=target?.msg; $('sheet').hidden=true; if(!m||m.deleted_at) return;
  if(m.message_type&&m.message_type!=='text') return toast('Пока можно пересылать только текстовые сообщения');
  fwdMsg=m; fwdMulti=null; const list=chats.filter(c=>!c.gone||current?.id===c.id);
  $('fwd-list').innerHTML=list.map(c=>`<button type="button" data-fc="${esc(c.id)}">${esc(c.title)}${c.type==='group'?' · группа':''}</button>`).join('')||'<p class="muted" style="padding:12px">Нет чатов для пересылки.</p>';
  $('fwd-sheet').hidden=false;
};
$('fwd-list').onclick=async e=>{
  const b=e.target.closest('[data-fc]'); if(!b||!fwdMsg) return; if(fwdMulti){ const arr=fwdMulti; fwdMulti=null; fwdMsg=null; $('fwd-sheet').hidden=true; fwdMany(arr,b.dataset.fc); return; } const m=fwdMsg; fwdMsg=null; $('fwd-sheet').hidden=true;
  const orig=m.fwd_name||(m.sender_id===me.id?(me.display_name||me.username):nameOf(m.sender_id));
  const {data,error}=await client.from('messages').insert({conversation_id:b.dataset.fc,sender_id:me.id,content:m.content,message_type:'text',fwd_name:orig}).select().single();
  if(error) return toast(/fwd_name/.test(error.message||'')?NEED_SQL:'Пересылка: '+error.message);
  if(current?.id===b.dataset.fc) appendMessage(data); loadChats().catch(()=>{}); toast('Переслано');
};
$('fwd-close').onclick=()=>{ $('fwd-sheet').hidden=true; fwdMsg=null; };
$('fwd-sheet').onclick=e=>{ if(e.target===$('fwd-sheet')){ $('fwd-sheet').hidden=true; fwdMsg=null; } };
// жалобы
function openReport(ctx){ repCtx=ctx; $('rep-sheet').hidden=false; }
$('act-report').onclick=()=>{ const m=target?.msg; $('sheet').hidden=true; if(!m||m.sender_id===me.id) return; openReport({userId:m.sender_id,msgId:m.id,convId:m.conversation_id,snap:(m.message_type&&m.message_type!=='text')?'['+m.message_type+']'+(m.content?' '+m.content:''):m.content}); };
$('rep-close').onclick=()=>{ $('rep-sheet').hidden=true; repCtx=null; };
$('rep-sheet').onclick=async e=>{
  if(e.target===$('rep-sheet')){ $('rep-sheet').hidden=true; repCtx=null; return; }
  const b=e.target.closest('[data-r]'); if(!b||!repCtx) return; const c=repCtx; repCtx=null; $('rep-sheet').hidden=true;
  const row={target_user:c.userId,conversation_id:String(c.convId||''),reason:b.dataset.r}; if(c.msgId) row.message_id=String(c.msgId); if(c.snap) row.snapshot=String(c.snap).slice(0,500);
  const {error}=await client.from('reports').insert(row); if(error) return toast(sqlErr(error));
  if(c.userId&&confirm('Жалоба отправлена. Заблокировать этого пользователя?')){ const {error:be}=await client.from('blocks').insert({blocker_id:me.id,blocked_id:c.userId}); toast(be?(/duplicate/i.test(be.message)?'Уже заблокирован':be.message):'Пользователь заблокирован'); } else toast('Жалоба отправлена. Спасибо!');
};
// действия с чатом: долгое нажатие
function openChatSheet(id){
  const c=chats.find(x=>x.id===id); if(!c) return; chatTarget=c;
  $('ch-title').textContent=c.title; $('ch-pin').textContent=c.pinned_at?'Открепить чат':'Закрепить чат'; $('ch-arch').textContent=c.archived?'Вернуть из архива':'В архив';
  $('chat-sheet').hidden=false;
}
async function chatFlag(flag,val){
  const c=chatTarget; if(!c) return; $('chat-sheet').hidden=true;
  if(flag==='pinned'&&val&&chats.filter(x=>x.pinned_at).length>=5) return toast('Можно закрепить не больше 5 чатов');
  const {error}=await client.rpc('set_chat_flag',{conv:String(c.id),flag,val}); if(error) return toast(sqlErr(error));
  if(flag==='cleared'&&current?.id===c.id) closeRoom();
  await loadChats().catch(()=>{});
  toast(flag==='pinned'?(val?'Чат закреплён':'Чат откреплён'):flag==='archived'?(val?'Чат в архиве':'Чат возвращён'):'Чат удалён');
}
$('ch-pin').onclick=()=>chatFlag('pinned',!chatTarget?.pinned_at);
$('ch-arch').onclick=()=>chatFlag('archived',!chatTarget?.archived);
$('ch-del').onclick=()=>{ if(!chatTarget) return; if(!confirm('Удалить чат «'+chatTarget.title+'»? История исчезнет только у вас, у собеседника она сохранится.')) return; chatFlag('cleared',true); };
$('ch-close').onclick=()=>$('chat-sheet').hidden=true;
$('chat-sheet').onclick=e=>{ if(e.target===$('chat-sheet')) $('chat-sheet').hidden=true; };
{ const L=$('chat-list');
  const lpS=e=>{ const b=e.target.closest('[data-chat]'); if(!b) return; lpHit=false; clearTimeout(lpT); lpT=setTimeout(()=>{ lpHit=true; navigator.vibrate?.(20); openChatSheet(b.dataset.chat); },520); };
  const lpE=()=>clearTimeout(lpT);
  L.addEventListener('touchstart',lpS,{passive:true}); L.addEventListener('touchend',lpE); L.addEventListener('touchmove',lpE,{passive:true}); L.addEventListener('touchcancel',lpE);
  L.addEventListener('contextmenu',e=>{ const b=e.target.closest('[data-chat]'); if(!b) return; e.preventDefault(); clearTimeout(lpT); lpHit=true; openChatSheet(b.dataset.chat); });
}
// админ: жалобы
let reportsList=[];
const RSN={spam:'Спам',abuse:'Оскорбления',scam:'Мошенничество',inappropriate:'Неприемлемое',other:'Другое'};
async function loadReports(){
  const {data,error}=await client.from('reports').select('*').order('created_at',{ascending:false}).limit(100); if(error) throw error;
  const ids=[...new Set((data||[]).flatMap(x=>[x.reporter_id,x.target_user]).filter(Boolean))], names={};
  if(ids.length){ const {data:ps}=await client.from('profiles').select('id,username,display_name').in('id',ids); (ps||[]).forEach(p=>names[p.id]=p); }
  reportsList=(data||[]).map(x=>({...x,rp:names[x.reporter_id],tg:names[x.target_user]})); return reportsList;
}
function reportsHtml(){
  if(!reportsList.length) return '<div class="card2">'+msg0('Жалоб пока нет.')+'</div>';
  const nm=u=>u?('@'+esc(u.username)):'—';
  return reportsList.map(r=>`<div class="card2 tk ${r.status==='done'?'done':''}"><div class="tkh"><span class="pill">${esc(RSN[r.reason]||r.reason)}</span><b>на ${nm(r.tg)}</b><span class="muted small">${dt(r.created_at)}</span></div><p class="muted small">от ${nm(r.rp)}</p>${r.snapshot?`<p>${esc(r.snapshot)}</p>`:''}<div class="tka">${r.target_user?`<button type="button" data-rp="chat" data-id="${r.target_user}" data-name="${esc(r.tg?(r.tg.display_name||r.tg.username):'')}">Открыть чат</button>`:''}<button type="button" data-rp="done" data-id="${r.id}">${r.status==='done'?'Вернуть':'Готово'}</button><button type="button" data-rp="del" data-id="${r.id}">Удалить</button></div></div>`).join('');
}
async function reportAct(a,id,name){
  try{
    if(a==='chat'){ closeAllPages(); return startDirectChat(id,name); }
    if(a==='done'){ const r=reportsList.find(x=>String(x.id)===String(id)); const {error}=await client.from('reports').update({status:r?.status==='done'?'new':'done'}).eq('id',id); if(error) throw error; }
    if(a==='del'){ if(!confirm('Удалить жалобу?')) return; const {error}=await client.from('reports').delete().eq('id',id); if(error) throw error; }
    await loadReports(); renderPage();
  }catch(e){ toast('Жалоба: '+(e.message||e)); }
}
function handleNativeIntent(){
  handleShare();
  let s=''; try{ s=window.KotakNative?.takeIntent?.()||''; }catch(e){} if(!s||!me) return; let it; try{ it=JSON.parse(s); }catch(e){ return; }
  if(it.type==='call'){ nativeCall=it; setTimeout(()=>{ if(nativeCall===it) nativeCall=null; },30000); if(call&&call.id===it.cid&&call.state==='ringing'){ nativeCall=null; if(it.action==='accept') acceptCall(); else if(it.action==='decline') endCall('declined',true); } }
  else if(it.type==='msg'){ const c=chats.find(x=>x.id===it.conv); if(c) openChat(c); }
}
window.addEventListener('kotak-intent',()=>handleNativeIntent());
async function nativeSess(){ try{ const N=window.KotakNative; if(!N?.saveSession||!me) return; const {data:{session}}=await client.auth.getSession(); if(session) N.saveSession(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY,session.access_token,me.id); }catch(e){} }
/* 0.64.1: ответ из уведомления хранится, пока сервер его не принял */
let obBusy=false;
async function flushOutbox(){
  if(!me||obBusy) return; obBusy=true;
  try{
    let q=[]; try{ q=JSON.parse(localStorage.getItem('kotak_outq')||'[]'); }catch(e){}
    const save=()=>localStorage.setItem('kotak_outq',JSON.stringify(q));
    const s=window.KotakNative?.takeOutbox?.();
    if(s) JSON.parse(s).forEach(o=>q.push({...o,uid:o.uid??me.id}));
    q=q.filter(o=>o.uid&&o.conv&&o.text); save();
    let sent=0;
    for(const o of q.filter(o=>o.uid===me.id)){
      const {error}=await client.from('messages').insert({conversation_id:o.conv,sender_id:me.id,content:o.text,message_type:'text'});
      if(error){ if(!/^(42501|23\d{3})$/.test(error.code||'')) continue; toast('Ответ из уведомления не отправлен'); }
      else sent++;
      q.splice(q.indexOf(o),1); save();
    }
    if(sent) loadChats().catch(()=>{});
  }catch(e){ console.warn('outbox',e); }
  finally{ obBusy=false; }
}
window.addEventListener('online',()=>flushOutbox());
/* 0.64.1: при выходе и смене аккаунта отвязываем уведомления от этого устройства */
async function dropPush(){
  try{ window.KotakNative?.saveSession?.('','','',''); }catch(e){}
  try{ const t=pref('ntok',''); if(t) await client.from('device_tokens').delete().eq('token',t); }catch(e){}
  try{ const reg=await navigator.serviceWorker?.getRegistration(); const sub=await reg?.pushManager?.getSubscription();
    if(sub){ await client.from('push_subscriptions').delete().eq('endpoint',sub.endpoint); await sub.unsubscribe(); } }catch(e){}
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden') nativeSess(); else { nativeSess(); flushOutbox(); } });
window.Capacitor?.Plugins?.App?.addListener?.('resume',()=>{ handleNativeIntent(); if(me) startCalls(); });
const IS_NATIVE=!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform());
const NPush=()=>window.Capacitor?.Plugins?.PushNotifications;
let nTok=null;
async function nativeRegister(){
  const P=NPush(); if(!P) throw new Error('push-плагин не найден');
  await P.removeAllListeners?.();
  P.addListener('registration',async t=>{ nTok=t.value; try{ setPref('ntok',nTok); await client.from('device_tokens').upsert({user_id:me.id,token:nTok,platform:'android',updated_at:new Date().toISOString()},{onConflict:'token'}); }catch(e){} });
  P.addListener('registrationError',e=>toast('Ошибка: '+(e.error||e.message||e)));
  await P.register();
}
async function toggleNativePush(){
  try{
    const P=NPush(); if(!P){ pushAvail=false; return toast('Уведомления недоступны в этом браузере'); }
    if(pushOn){ const t=pref('ntok',''); if(t) await client.from('device_tokens').delete().eq('token',t); setPref('npush','0'); pushOn=false; toast('Уведомления выключены'); return renderPageIf(); }
    let r=await P.checkPermissions(); if(r.receive!=='granted') r=await P.requestPermissions();
    if(r.receive!=='granted') return toast('Разрешение не выдано. Включи уведомления для сайта в настройках браузера.');
    await nativeRegister(); setPref('npush','1'); pushOn=true; toast('Уведомления включены'); renderPageIf();
  }catch(e){ toast('Ошибка: '+(e.message||e)); }
}
const pushSupported=()=>'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone=window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function keyToBytes(b64){const p='='.repeat((4-b64.length%4)%4);const r=atob((b64+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)));}
async function updatePushBtn(){
  if(IS_NATIVE){ pushAvail=!!NPush(); pushOn=pushAvail&&pref('npush','0')==='1'; if(pushOn&&me) nativeRegister().catch(()=>{}); return renderPageIf(); }
  if(!pushSupported()){ pushAvail=false; pushOn=false; return renderPageIf(); }
  const reg=await navigator.serviceWorker.ready; const sub=await reg.pushManager.getSubscription();
  pushOn=!!sub; renderPageIf();
}
async function togglePush(){
  if(IS_NATIVE) return toggleNativePush();
  try{
    if(isIOS&&!isStandalone) return toast('На iPhone сначала добавь сайт на экран «Домой»: Поделиться → На экран Домой. Потом открой его оттуда.');
    const reg=await navigator.serviceWorker.ready; const existing=await reg.pushManager.getSubscription();
    if(existing){ await client.from('push_subscriptions').delete().eq('endpoint',existing.endpoint); await existing.unsubscribe(); toast('Уведомления выключены'); return updatePushBtn(); }
    if(!cfg.VAPID_PUBLIC_KEY) throw new Error('В config.js нет VAPID_PUBLIC_KEY');
    const perm=await Notification.requestPermission();
    if(perm!=='granted') return toast('Разрешение не выдано. Включи уведомления для сайта в настройках браузера.');
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyToBytes(cfg.VAPID_PUBLIC_KEY)});
    const j=sub.toJSON();
    const {error}=await client.from('push_subscriptions').upsert({user_id:me.id,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth},{onConflict:'endpoint'});
    if(error){ await sub.unsubscribe(); throw error; }
    toast('Уведомления включены'); updatePushBtn();
  }catch(e){ toast('Уведомления: '+(e.message||e)); }
}
const APP_VERSION='0.64.23';
async function runDiag(){
  const out=[]; const t=async(name,fn)=>{ try{ const r=await fn(); out.push((r&&r.error?'[FAIL] ':'[OK] ')+name+(r&&r.error?': '+r.error.message:'')); }catch(e){ out.push('[FAIL] '+name+': '+(e.message||e)); } };
  await t('messages.reply_to_id',()=>client.from('messages').select('id,reply_to_id').limit(1));
  await t('таблица reactions',()=>client.from('reactions').select('message_id,user_id,emoji').limit(1));
  await t('связь reactions → messages',()=>client.from('reactions').select('message_id,messages!inner(conversation_id)').limit(1));
  await t('conversations.type/title',()=>client.from('conversations').select('id,type,title').limit(1));
  alert(out.join('\n')+'\n\nЕсли есть [FAIL] — выполни SQL из v9 в Supabase → SQL Editor ещё раз.');
}

/* ---- v17: страницы настроек, редактирование профиля, локальные предпочтения ---- */
let pageDepth=0, pushOn=false, pushAvail=true, curPage=null, edUserOk=true, edTimer=null;
const pref=(k,d)=>{ try{ const v=localStorage.getItem('kotak_'+k); return v===null?d:v; }catch(e){ return d; } };
const SYNC_KEYS=['theme','wp','wpl','wpdim','wpimg','ct_bg','ct_ac','ct_ui','ct_base','mc_out','mc_in','bop','kb','fs','time','folders','qrx','hidden','hpin'];
let syncT=null;
const settingsObj=()=>{ const o={}; for(const k of SYNC_KEYS){ const v=pref(k,null); if(v!==null&&!(k==='wpimg'&&v.startsWith('data:'))) o[k]=v; } return o; };
function queueSync(){ if(!me) return; clearTimeout(syncT); syncT=setTimeout(async()=>{ try{ const s=settingsObj(); const {error}=await client.from('profiles').update({settings:s}).eq('id',me.id); if(!error) me.settings=s; }catch(e){} },1200); }
const setPref=(k,v)=>{ try{ localStorage.setItem('kotak_'+k,v); }catch(e){} if(SYNC_KEYS.includes(k)) queueSync(); };
async function uploadWp(blob){ const path=`${me.id}/wp-${Date.now()}.jpg`; const up=await client.storage.from('avatars').upload(path,blob,{contentType:blob.type||'image/jpeg',cacheControl:'31536000'}); if(up.error) throw up.error; return client.storage.from('avatars').getPublicUrl(path).data.publicUrl; }
function rmWp(u){ try{ const p=avPath(u); if(p&&/\/wp-/.test(p)) client.storage.from('avatars').remove([p]).catch(()=>{}); }catch(e){} }
async function pullSettings(){ const s=me&&me.settings;
  if(s&&typeof s==='object'&&Object.keys(s).length){ for(const k of SYNC_KEYS){ if(s[k]!==undefined){ try{ localStorage.setItem('kotak_'+k,s[k]); }catch(e){} } } applyPrefs(); return; }
  const im=pref('wpimg',''); if(im.startsWith('data:')){ try{ const b=await (await fetch(im)).blob(); localStorage.setItem('kotak_wpimg',await uploadWp(b)); }catch(e){} }
  queueSync(); }
const mixHex=(a,b,t)=>{ const x=parseInt(a.slice(1),16), y=parseInt(b.slice(1),16), m=s=>Math.round((x>>s&255)*(1-t)+(y>>s&255)*t); return '#'+((1<<24)|(m(16)<<16)|(m(8)<<8)|m(0)).toString(16).slice(1); };
const HEX6=/^#[0-9a-f]{6}$/i;
const BC_OUT=['#1170ea','#7c5cff','#16a34a','#e11d74','#f59e0b','#0ea5a4','#475569'], BC_IN=['#111b30','#1f2937','#2d2147','#1d3b2f','#3d2c1b','#ffffff','#e5e7eb'];
function bcText(h){ const n=parseInt(h.slice(1),16); return (0.299*(n>>16)+0.587*(n>>8&255)+0.114*(n&255))>150?'#111':'#fff'; }
function applyBubbleColors(){ const de=document.documentElement, ct=pref('theme','dark')==='custom', op=ct?Math.min(100,Math.max(20,+pref('bop','100')||100)):100;
  for(const [k,c,d] of [['o','mc_out',BC_OUT[0]],['i','mc_in',BC_IN[0]]]){ let v=pref(c,''), ok=HEX6.test(v); if(!ok&&op<100){ v=d; ok=true; }
    de.classList.toggle('m'+k+'-c',ok); if(ok){ const n=parseInt(v.slice(1),16); de.style.setProperty('--m'+k,op<100?`rgba(${n>>16},${n>>8&255},${n&255},${op/100})`:v); de.style.setProperty('--m'+k+'t',bcText(v)); } }
  de.classList.toggle('bt',op<100); }
function bcPage(){
  const sec=(title,key,list)=>{ const cur=pref(key,'').toLowerCase(), own=cur&&!list.includes(cur);
    return `<p class="tiny muted" style="padding:0 6px">${title}</p><div class="card2 bc"><div class="bcs"><button type="button" class="bcw bcd ${cur?'':'on'}" data-bc="${key}" data-v="" title="По умолчанию">⟲</button>${list.map(c=>`<button type="button" class="bcw ${cur===c?'on':''}" data-bc="${key}" data-v="${c}" style="background:${c}"></button>`).join('')}<label class="bcw bcp ${own?'on':''}" style="background:${own?cur:'conic-gradient(red,yellow,lime,aqua,blue,magenta,red)'}"><input type="color" data-bcin="${key}" value="${cur||list[0]}"></label></div></div>`; };
  return '<div class="bcpv"><div class="m" style="align-self:flex-start">Входящее сообщение</div><div class="m me" style="align-self:flex-end">Исходящее сообщение</div></div>'
    +sec('Исходящие сообщения','mc_out',BC_OUT)+sec('Входящие сообщения','mc_in',BC_IN)
    +'<p class="tiny muted" style="padding:0 6px">Меняется только цвет пузырей сообщений. Тема и остальной интерфейс не затрагиваются. ⟲ — вернуть стандартный цвет, радужный круг — любой свой цвет.</p>';
}
function ctPage(){
  const on=pref('theme','dark')==='custom', op=+pref('bop','100')||100;
  const sec=(title,key,list)=>{ const cur=pref(key,'').toLowerCase(), own=cur&&!list.includes(cur);
    return `<p class="tiny muted" style="padding:0 6px">${title}</p><div class="card2 bc"><div class="bcs"><button type="button" class="bcw bcd ${cur?'':'on'}" data-bc="${key}" data-v="" title="По умолчанию">⟲</button>${list.map(c=>`<button type="button" class="bcw ${cur===c?'on':''}" data-bc="${key}" data-v="${c}" style="background:${c}"></button>`).join('')}<label class="bcw bcp ${own?'on':''}" style="background:${own?cur:'conic-gradient(red,yellow,lime,aqua,blue,magenta,red)'}"><input type="color" data-bcin="${key}" value="${cur||list[0]}"></label></div></div>`; };
  return `<button type="button" class="primary" data-ctuse="1" style="width:100%;margin-bottom:12px">${on?'Своя тема включена ✓ (выключить)':'Включить свою тему'}</button>`
    +'<div class="card2">'+rowHtml({t:'Основа',seg:'ct_base'})+'</div>'
    +sec('Цвет фона','ct_bg',['#050914','#0b0f1a','#120a1f','#0a1a14','#1a0f0a','#000000','#f2f2f7'])
    +sec('Цвет интерфейса (шапки, панели, карточки)','ct_ui',['#0f1a33','#1a1030','#0f241c','#2a1a12','#1c1c22','#12263a','#ffffff'])
    +sec('Акцент (кнопки, ссылки)','ct_ac',['#168bff','#a855f7','#22c55e','#f43f5e','#f59e0b','#06b6d4'])
    +`<p class="tiny muted" style="padding:0 6px">Прозрачность пузырей: <b id="bop-v">${op}%</b></p><div class="card2" style="padding:14px"><input type="range" min="20" max="100" step="5" value="${op}" data-rng="bop" style="width:100%"></div><p class="tiny muted" style="padding:0 6px">Прозрачным становится только фон пузыря, буквы остаются чёткими. Обои меняются в «Обои».</p>`
    +bcPage();
}
function applyPrefs(){
  applyBubbleColors();
  document.documentElement.style.setProperty('--msg-fs',({s:'14px',m:'16px',l:'18px'})[pref('fs','m')]||'16px');
  document.body.classList.toggle('hide-time',pref('time','1')==='0');
  const th=pref('theme','dark'), lt=th==='light', am=th==='amoled', ct=th==='custom', de=document.documentElement;
  const cl=lt||(ct&&pref('ct_base','dark')==='light'); let ctBg='';
  de.classList.toggle('amoled',am); de.classList.toggle('light',cl); de.classList.toggle('ct',ct);
  de.classList.toggle('classic',pref('classic','0')==='1');
  for(const p of ['--bg','--s1','--s2','--s3','--sf','--pr','--ac','--glow','--ui']) de.style.removeProperty(p); de.classList.remove('ctui');
  if(ct){ const bg=pref('ct_bg',''), ac=pref('ct_ac','');
    if(HEX6.test(bg)){ ctBg=bg; const st=de.style; st.setProperty('--bg',bg); st.setProperty('--s1',mixHex(bg,'#ffffff',cl?.6:.04)); st.setProperty('--s2',mixHex(bg,'#ffffff',cl?.6:.08)); st.setProperty('--s3',cl?mixHex(bg,'#000000',.06):mixHex(bg,'#ffffff',.13)); if(cl) st.setProperty('--sf',bg); }
    { const ui=pref('ct_ui',''); if(HEX6.test(ui)){ const st=de.style; st.setProperty('--ui',ui); st.setProperty('--s1',ui); st.setProperty('--s2',mixHex(ui,cl?'#000000':'#ffffff',cl?.03:.06)); st.setProperty('--s3',mixHex(ui,cl?'#000000':'#ffffff',cl?.08:.14)); st.setProperty('--sf',ui); de.classList.add('ctui'); } }
    if(HEX6.test(ac)){ de.style.setProperty('--pr',ac); de.style.setProperty('--ac',ac); de.style.setProperty('--glow',`0 0 22px ${ac}55`); } }
  const wid=pref(lt?'wpl':'wp','none'); let bg='none';
  if(wid==='custom'){ const im=pref('wpimg',''); if(im){ const d=(+pref('wpdim','0'))/100, v=lt?'255,255,255':'0,0,0'; bg=(d?`linear-gradient(rgba(${v},${d}),rgba(${v},${d})),`:'')+`url("${im}") center/cover no-repeat`; } }
  else{ const w=(lt?WALLS_L:WALLS).find(x=>x[0]===wid); if(w&&w[2]) bg=w[2]; }
  de.style.setProperty('--wp',bg); paintTheme();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',ctBg||(cl?'#f2f2f7':am?'#000000':'#050914'));
  try{ const i=window.KotakNative?.insets?.(); if(i) spheraInsets(...i.split(',').map(Number)); }catch(e){}
  try{ window.KotakNative?.bars?.(ctBg||(cl?'#f2f2f7':am?'#000000':'#050914')); }catch(e){}
  document.querySelector('meta[name=color-scheme]')?.setAttribute('content',cl?'light':'dark');
}
function pickWallpaper(){
  const inp=document.createElement('input'); inp.type='file'; inp.accept='image/*';
  inp.onchange=()=>{ const f=inp.files&&inp.files[0]; if(!f) return;
    edImage(f,{mode:'wall',onDone:async blob=>{ const old=pref('wpimg',''); let val='';
      if(me){ try{ toast('Загружаю обои…'); val=await uploadWp(blob); }catch(e){} }
      if(val) toast('Обои установлены');
      else{ val=await new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(fr.result); fr.readAsDataURL(blob); }); toast('Обои сохранены только на этом устройстве'); }
      try{ localStorage.setItem('kotak_wpimg',val); }catch(e){ return toast('Не удалось сохранить обои'); }
      rmWp(old); setPref(pref('theme','dark')==='light'?'wpl':'wp','custom'); applyPrefs(); renderPage(); }}); };
  inp.click();
}
let actx=null;
// Звуки (WebAudio, без файлов). Нота: [сдвиг с, частота от, частота до, длит. с, тип, громкость]
const SND_MSG=[
 {id:'classic',n:'Классика',s:[[0,880,1320,.25,'sine',.18]]},
 {id:'drop',n:'Капля',s:[[0,1175,880,.18,'sine',.2],[.12,880,659,.22,'sine',.16]]},
 {id:'chime',n:'Колокольчик',s:[[0,988,988,.3,'triangle',.14],[.1,1319,1319,.3,'triangle',.14],[.2,1760,1760,.45,'triangle',.12]]},
 {id:'pop',n:'Пузырь',s:[[0,400,900,.12,'sine',.24]]},
 {id:'knock',n:'Стук',s:[[0,220,160,.09,'square',.1],[.14,220,160,.09,'square',.1]]},
 {id:'ping',n:'Звонкий',s:[[0,1568,1568,.5,'sine',.16],[0,3136,3136,.3,'sine',.04]]},
 {id:'ip_tri',n:'iPhone · Три тона',s:[[0,1319,1319,.35,'sine',.15],[0,2638,2638,.2,'sine',.03],[.13,1568,1568,.35,'sine',.15],[.13,3136,3136,.2,'sine',.03],[.26,1976,1976,.6,'sine',.15],[.26,3951,3951,.3,'sine',.03]]},
 {id:'ip_note',n:'iPhone · Нота',s:[[0,1319,1319,.6,'sine',.16],[0,2638,2638,.3,'sine',.035],[.0,3957,3957,.15,'sine',.015]]},
 {id:'ip_chord',n:'iPhone · Аккорд',s:[[0,988,988,.7,'sine',.1],[.02,1245,1245,.7,'sine',.1],[.04,1480,1480,.8,'sine',.1],[0,1976,1976,.3,'sine',.02]]},
 {id:'ip_glass',n:'iPhone · Стекло',s:[[0,2093,2093,.7,'sine',.12],[0,4186,4186,.25,'sine',.04],[0,6279,6279,.12,'sine',.015]]},
 {id:'ip_bell',n:'iPhone · Колокол',s:[[0,1760,1760,.9,'sine',.12],[0,2349,2349,.7,'sine',.07],[0,3520,3520,.4,'sine',.03]]},
 {id:'ip_rebound',n:'iPhone · Отскок',s:[[0,1568,1175,.14,'sine',.16],[.17,1568,1175,.14,'sine',.13],[.32,1568,1175,.14,'sine',.1],[.45,1568,1175,.2,'sine',.07]]},
 {id:'ip_pop',n:'iPhone · Щелчок',s:[[0,1500,2200,.05,'sine',.2],[.07,1200,1800,.06,'sine',.12]]}
];
const SND_RING=[
 {id:'classic',n:'Классика',gap:1600,s:[[0,880,880,.35,'sine',.07]]},
 {id:'melody',n:'Мелодия',gap:2600,s:[[0,523,523,.22,'sine',.09],[.25,659,659,.22,'sine',.09],[.5,784,784,.22,'sine',.09],[.75,1047,1047,.4,'sine',.09]]},
 {id:'digital',n:'Цифровой',gap:1800,s:[[0,1000,1000,.12,'square',.04],[.18,1000,1000,.12,'square',.04],[.36,1000,1000,.12,'square',.04]]},
 {id:'soft',n:'Мягкий',gap:2200,s:[[0,660,660,.5,'sine',.08],[.5,523,523,.6,'sine',.08]]},
 {id:'ip_open',n:'iPhone · Открытие',gap:3200,s:[[0,659,659,.35,'sine',.09],[.18,784,784,.35,'sine',.09],[.36,988,988,.35,'sine',.09],[.54,1319,1319,.8,'sine',.09],[.54,2638,2638,.4,'sine',.02]]},
 {id:'ip_refl',n:'iPhone · Отражение',gap:3000,s:[[0,784,784,.5,'triangle',.08],[.3,988,988,.5,'triangle',.08],[.6,1175,1175,.5,'triangle',.08],[.9,1568,1568,1,'triangle',.08],[1.2,1175,1175,.9,'triangle',.06]]},
 {id:'ip_marimba',n:'iPhone · Маримба',gap:2200,s:[[0,880,880,.18,'sine',.1],[.14,1109,1109,.18,'sine',.1],[.28,1319,1319,.18,'sine',.1],[.42,1109,1109,.18,'sine',.1],[.56,1319,1319,.18,'sine',.1],[.7,1760,1760,.35,'sine',.1]]},
 {id:'retro',n:'Ретро',gap:2000,s:[[0,880,880,.08,'square',.035],[.1,1100,1100,.08,'square',.035],[.2,880,880,.08,'square',.035],[.3,1100,1100,.08,'square',.035],[.4,880,880,.08,'square',.035],[.5,1100,1100,.08,'square',.035]]}
];
const sndSel=(list,key)=>list.find(x=>x.id===pref(key,''))||list[0];
function playSeq(seq){ try{ actx=actx||new (window.AudioContext||window.webkitAudioContext)(); actx.resume?.(); const t=actx.currentTime; for(const [o,f0,f1,d,ty,v] of seq){ const os=actx.createOscillator(), g=actx.createGain(), a=t+o; os.type=ty; os.frequency.setValueAtTime(f0,a); if(f1!==f0) os.frequency.exponentialRampToValueAtTime(f1,a+Math.min(d,.1)); g.gain.setValueAtTime(.0001,a); g.gain.exponentialRampToValueAtTime(v,a+.015); g.gain.exponentialRampToValueAtTime(.0001,a+d); os.connect(g); g.connect(actx.destination); os.start(a); os.stop(a+d+.02); } }catch(e){} }
function beep(){ playSeq(sndSel(SND_MSG,'snd_msg').s); }
function sndPage(){
  const sec=(title,key,list)=>{ const cur=sndSel(list,key).id;
    return `<p class="tiny muted" style="padding:0 6px">${title}</p><div class="card2">${list.map(x=>`<div class="srow" data-snds="${key}" data-v="${x.id}" style="cursor:pointer"><span class="tx">${x.n}</span>${cur===x.id?CHECK:''}<button type="button" class="go" data-sndp="${key}" data-v="${x.id}" aria-label="Прослушать">▶</button></div>`).join('')}</div>`; };
  return curPage==='sndring'?sec('Входящий звонок','snd_ring',SND_RING):sec('Сообщения','snd_msg',SND_MSG);
}
function notifyIncoming(m){
  if(mutedSet().has(m.conversation_id)) return;
  if(current&&m.conversation_id===current.id&&document.visibilityState==='visible') return;
  if(pref('snd','1')==='1') beep();
  if(pref('vib','1')==='1') navigator.vibrate?.(80);
  if(document.visibilityState!=='visible') return;
  const c=chats.find(x=>x.id===m.conversation_id);
  if(pref('prev','1')!=='1'||!c) return toast('Новое сообщение');
  const p=c.participants.find(x=>x.user_id===m.sender_id)?.profiles;
  const body=callPrev(m)||(m.message_type==='voice'?'Голосовое':m.message_type==='image'?(m.content==='[[stk]]'?'Стикер':'Фото'):m.message_type==='video'?'Видео':(m.content||'Вложение'));
  toast((c.type==='group'?c.title+' · '+(p?.display_name||p?.username||''):c.title)+': '+body.slice(0,80));
}
function openPage(el){ el.hidden=false; history.pushState({pg:1},''); pageDepth++; }
const closePage=()=>{ if(pageDepth>0) history.back(); };
const renderPageIf=()=>{ if(!$('spage').hidden) renderPage(); };
const IC={
  user:'<circle cx="12" cy="8" r="3.500"/><path d="M5 20c1-4 4-5.500 7-5.500s6 1.500 7 5.500"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  bell:'<path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21h4"/>',
  chat:'<path d="M12 4C7.600 4 4 7 4 10.800c0 1.900.9 3.600 2.400 4.800-.1 1.400-.7 2.500-1.500 3.300 1.900-.1 3.400-.8 4.400-1.700.9.200 1.800.3 2.700.3 4.400 0 8-3 8-6.700S16.400 4 12 4z"/>',
  db:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12v6c0 1.700 3.100 3 7 3s7-1.300 7-3v-6"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.400-1 .9-1 1.700M12 17h.01"/>',
  shield:'<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  out:'<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>'
};
const ico=n=>`<svg viewBox="0 0 24 24">${IC[n]||''}</svg>`;
const CHEV='<svg class="chev" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>';
const CHECK='<svg class="chev" style="color:var(--ac)" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
const POLICY=[
['Кто мы','SPHERA — небольшой мессенджер. Его делает и поддерживает один человек — владелец аккаунта @owner. Связаться можно в приложении: Настройки → О приложении → Поддержка.'],
['Какие данные мы храним','Имя пользователя (username), отображаемое имя, описание профиля и фото, если вы их добавили. Ваши сообщения, реакции, ответы, голосовые, фото и видео. Дату регистрации и последнего входа. Список заблокированных вами людей и ваши настройки приватности. Обращения, которые вы отправили через «Сообщить об ошибке» или «Предложить улучшение». Если включены push-уведомления, то технический адрес подписки вашего устройства.'],
['Чего мы не собираем','Мы не просим телефон и настоящий email: вход идёт по username. Мы не продаём данные и не показываем рекламу.'],
['Пароль','Пароль хранится в Supabase только в виде необратимого хеша. Владелец приложения не может его увидеть или восстановить.'],
['Где хранятся данные','Данные лежат у сторонних сервисов: база, файлы и вход — в Supabase, сайт размещён на GitHub Pages. Они обрабатывают данные по своим правилам. Сообщения хранятся на сервере и сейчас не защищены сквозным шифрованием.'],
['Фото, видео и голосовые','Файлы в чатах автоматически удаляются с сервера через 15 дней после отправки. Фото профиля хранится, пока вы его не удалите или не замените.'],
['Кто что видит','Ваши сообщения видят участники чата. Ваш username и имя видны другим пользователям при поиске. Статус «в сети» можно скрыть: Настройки → Конфиденциальность. Там же можно ограничить, кто может вам писать, и заблокировать пользователя. Владелец приложения имеет доступ к списку аккаунтов (username, даты регистрации и входа) и к обращениям в поддержку. Читать вашу переписку он не собирается и не использует её.'],
['Данные на вашем устройстве','Часть настроек (тема, размер текста, обои, звук, мьют чатов) хранится только в вашем браузере и на сервер не отправляется.'],
['Ваши права','Вы можете изменить имя, username, описание и фото в профиле, удалить своё сообщение и заблокировать пользователя. Если хотите удалить аккаунт и данные полностью, напишите в поддержку. Автоматического удаления аккаунта в приложении пока нет.'],
['Дети','SPHERA не предназначен для детей младше 13 лет.'],
['Изменения','Если правила изменятся, мы обновим этот текст и дату вверху страницы.'],
];
const SETTINGS=[
  {id:'account',t:'Аккаунт',i:'user',rows:[{t:'Управление профилем',i:'user',go:'edit'},{t:'Статус',i:'user',vf:()=>myStatus()||'Не задан',go:'mystatus'},{t:'Мой бюджет',i:'db',act:'budget'},{t:'Друзья бюджета',i:'db',act:'budfr'},{t:'Синхронизация бюджета',i:'db',act:'budsync'},{t:'Выйти из аккаунта',i:'out',act:'logout',danger:1}]},
  {id:'privacy',t:'Конфиденциальность',i:'lock',rows:[{t:'Активные сеансы',go:'sessions'},{t:'Скрытые чаты',go:'hidchats'},{t:'Видимость статуса',vf:()=>PVL.privacy_status[me?.privacy_status||'all']||'Все',go:'pv-status'},{t:'Кто может писать',vf:()=>PVL.privacy_write[me?.privacy_write||'all']||'Все',go:'pv-write'},{t:'Видимость профиля',v:'Все',soon:1},{t:'Чёрный список',go:'blocklist'},{t:'Блокировка пользователей',go:'blockuser'}]},
  {id:'notif',t:'Уведомления',i:'bell',extra:()=>batTip(),rows:[{t:'Получать уведомления',sw:1,act:'push'},{t:'Звук сообщений',sw:1,act:'snd'},{t:'Звук уведомлений',go:'sndmsg',vf:()=>sndSel(SND_MSG,'snd_msg').n},{t:'Рингтон звонка',go:'sndring',vf:()=>sndSel(SND_RING,'snd_ring').n},{t:'Предпросмотр текста',sw:1,act:'prev'},{t:'Вибрация',sw:1,act:'vib'},{t:'Уведомления отдельных чатов',go:'mute'}]},
  {id:'chats',t:'Настройки чатов',i:'chat',rows:[{t:'Новогоднее оформление',sw:1,act:'winter'},{t:'Классический дизайн',sw:1,act:'classic'},{t:'Размер текста',seg:'fs'},{t:'Быстрая реакция (двойной тап)',go:'qrx',vf:()=>qrxGet()},{t:'Обои',go:'wp'},{t:'Цвет сообщений',go:'bubbles'},{t:'Тема',seg:'theme'},{t:'Настроить свою тему',go:'ctheme'},{t:'Клавиатура после отправки',seg:'kb'},{t:'Автовоспроизведение видео',sw:1,act:'autoplay'},{t:'Автозагрузка медиа',sw:1,act:'autoload'},{t:'Отображение времени сообщений',sw:1,act:'time'}]},
  {id:'data',t:'Данные и память',i:'db',rows:[{t:'Мои файлы в чатах',go:'files'}]},
  {id:'lang',t:'Язык',i:'globe',rows:[{t:'Русский',lg:'ru'},{t:'Қазақша',lg:'kk'},{t:'English',lg:'en'}]},
  {id:'update',t:'Обновление',i:'info',custom:updPage,after:updCheck},
  {id:'about',t:'О приложении',i:'info',about:1,rows:[{t:'Telegram-канал SPHERA',i:'chat',url:'https://t.me/kotak_app'},{t:'Поддержка',go:'support'},{t:'Политика конфиденциальности',go:'policy'}]},
  {id:'help',t:'Помощь',i:'help',rows:[{t:'Разработчик',go:'support'},{t:'FAQ',go:'faq'},{t:'Сообщить об ошибке',go:'fb-bug'},{t:'Предложить улучшение',go:'fb-idea'},{t:'Проверить базу данных',act:'diag',chev:1}]}
];
const SWD={snd:'1',prev:'1',vib:'1',autoplay:'0',autoload:'1',time:'1',winter:'1'};
const SEGS={fs:[['s','Мелкий'],['m','Обычный'],['l','Крупный']],theme:[['dark','Синяя'],['amoled','Чёрная'],['light','Белая'],['custom','Своя']],kb:[['hide','Скрыть'],['keep','Оставить']],ct_base:[['dark','Тёмная'],['light','Светлая']],wpdim:[['0','Нет'],['25','Слабо'],['50','Сильно']]};
const SEGD={fs:'m',theme:'dark',wpdim:'0',kb:'hide',ct_base:'dark'};
const WALLS_L=[['none','Без обоев',''],['paper','Бумага','#f7f5f0'],['mist','Туман','#e8edf3'],['mint','Мята','#e4f0e8'],['sky','Небо','#dfeaf7'],['rose','Роза','#f5e6e9'],['sand','Песок','#efe6d8'],['stone','Камень','#dcdce1']];
const WALLS=[['none','Без обоев',''],['aurora','Аврора','radial-gradient(600px 400px at 15% 10%,#168bff40,transparent 60%),radial-gradient(500px 400px at 90% 95%,#00bfff2a,transparent 60%)'],['night','Ночь','linear-gradient(180deg,#050914,#0c1d44)'],['violet','Фиолет','linear-gradient(160deg,#0a0a1f,#1d1450 60%,#0b1a3a)'],['teal','Бирюза','linear-gradient(160deg,#04141a,#08404f)'],['graphite','Графит','#0b0d13']];
const mutedSet=()=>{ try{ return new Set(JSON.parse(pref('muted','[]'))); }catch(e){ return new Set(); } };
const FAQ=[['Как найти человека?','Вкладка «Контакты» → поиск по @username → кнопка «Написать».'],['Как создать группу?','В шапке списка чатов нажми ⋮ → «Новая группа», выбери участников по username.'],['Сколько хранятся фото и видео?','Файлы из чатов удаляются автоматически через 15 дней, текст остаётся.'],['Как сменить фото профиля?','Профиль → нажми на аватар → «Изменить фото».'],['Не приходят уведомления','Настройки → Уведомления → «Новые сообщения». На iPhone сначала добавь сайт на экран «Домой» (Поделиться → На экран Домой) и открой оттуда.'],['Можно ли восстановить пароль?','Пока нет: вход только по username и паролю. Запомни пароль.']];
const fbBox=k=>`<div class="card2" style="padding:14px"><label class="fld"><span>${k==='bug'?'Что пошло не так?':'Что улучшить или добавить?'}</span><textarea id="fb-text" rows="6" maxlength="1500" placeholder="Опиши подробнее"></textarea></label></div><button type="button" class="primary" id="fb-send" data-kind="${k}">Отправить</button>`;
SETTINGS.push(
 {id:'mute',t:'Уведомления чатов',parent:'notif',hidden:1,custom:()=>{ const m=mutedSet(); return '<p class="tiny muted" style="padding:0 6px">Без звука, вибрации и push-уведомлений для выбранных чатов.</p><div class="card2">'+(chats.map(c=>`<button type="button" class="srow" data-mute="${c.id}"><span class="tx">${esc(c.title)}</span><span class="sw ${m.has(c.id)?'':'on'}"></span></button>`).join('')||'<p class="muted" style="padding:18px">Чатов пока нет.</p>')+'</div>'; }},
 {id:'bubbles',t:'Цвет сообщений',parent:'chats',hidden:1,custom:bcPage},
 {id:'ctheme',t:'Своя тема',parent:'chats',hidden:1,custom:ctPage},
 {id:'qrx',t:'Быстрая реакция',parent:'chats',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Ставится двойным нажатием на сообщение.</p><div class="card2"><div class="qrx-g">'+BIGEMO.map(x=>`<button type="button" class="${x===qrxGet()?'on':''}" data-qrx="${x}">${x}</button>`).join('')+'</div></div>'},
 {id:'sndmsg',t:'Звук уведомлений',parent:'notif',hidden:1,custom:sndPage},
 {id:'sndring',t:'Рингтон звонка',parent:'notif',hidden:1,custom:sndPage},
 {id:'wp',t:'Обои',parent:'chats',hidden:1,custom:()=>{ const lt=pref('theme','dark')==='light', w=pref(lt?'wpl':'wp','none'), im=pref('wpimg',''), ph=lt?'#f2f2f7':'#0b1428';
    const up='<button type="button" class="wp wp-up" data-wpup="1"><b>＋</b><span>Своё фото</span></button>';
    const cu=im?`<button type="button" class="wp ${w==='custom'?'on':''}" data-wp="custom" style="background:url('${im}') center/cover no-repeat"><span>Моё фото</span></button>`:'';
    const list=(lt?WALLS_L:WALLS).map(([k,n,bg])=>`<button type="button" class="wp ${w===k?'on':''}" data-wp="${k}" style="background:${bg||ph}"><span>${n}</span></button>`).join('');
    const extra=im?'<div class="card2" style="margin-top:14px">'+(w==='custom'?rowHtml({t:'Притушить фото',seg:'wpdim'}):'')+'<button type="button" class="srow danger" data-wpdel="1"><span class="tx">Удалить своё фото</span></button></div>':'';
    return '<div class="wps">'+up+cu+list+'</div>'+extra; }},
 {id:'files',t:'Мои файлы в чатах',parent:'data',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Файлы, которые ты отправил и которые ещё хранятся. Через 15 дней после отправки они удаляются автоматически.</p><div class="card2" id="files-box"><p class="muted" style="padding:18px">Считаю…</p></div><button type="button" class="primary" id="files-clear" style="margin-top:14px;width:100%">Очистить мои файлы</button>',after:async()=>{ const fc=$('files-clear'); if(fc) fc.onclick=()=>clearMyFiles(fc);
   const T=[['image','Фото'],['video','Видео'],['voice','Голосовые']];
   const r=await Promise.all(T.map(([t])=>client.from('messages').select('id',{count:'exact',head:true}).eq('sender_id',me.id).eq('message_type',t).is('media_deleted_at',null).not('media_path','is',null)));
   const b=$('files-box'); if(!b||curPage!=='files') return;
   b.innerHTML=T.map(([t,n],i)=>`<div class="srow"><span class="tx">${n}</span><span class="val">${r[i].error?'—':r[i].count||0}</span></div>`).join('');
 }},
 {id:'faq',t:'FAQ',parent:'help',hidden:1,custom:()=>'<div class="card2">'+FAQ.map(([q,a])=>`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')+'</div>'},
 {id:'fb-bug',t:'Сообщить об ошибке',parent:'help',hidden:1,custom:()=>fbBox('bug')},
 {id:'fb-idea',t:'Предложить улучшение',parent:'help',hidden:1,custom:()=>fbBox('idea')}
);
applyPrefs();
const swOn=a=>a==='push'?pushOn:a==='classic'?pref('classic','0')==='1':a==='winter'?pref('winter','1')==='1':pref(a,SWD[a])==='1';
function rowHtml(r){
  if(r.seg){ const f=pref(r.seg,SEGD[r.seg]); return `<div class="srow seg-row"><span class="tx">${r.t}</span><span class="segs">${SEGS[r.seg].map(([k,n])=>`<button type="button" data-seg="${r.seg}" data-v="${k}" class="${f===k?'on':''}">${n}</button>`).join('')}</span></div>`; }
  const ic=r.i?`<span class="ic">${ico(r.i)}</span>`:'';
  let right='';
  if(r.soon) right=(r.v?`<span class="val">${r.v}</span>`:'')+'<span class="pill">Скоро</span>'+(r.sw?'<span class="sw"></span>':'');
  else if(r.act==='push'&&!pushAvail) right='<span class="val">Недоступно</span>';
  else if(r.sw) right=`<span class="sw ${swOn(r.act)?'on':''}"></span>`;
  else if(r.chk) right=CHECK;
  else if(r.lg) right=LANG===r.lg?CHECK:'';
  else if(r.vf) right=`<span class="val">${r.vf()}</span>`+CHEV;
  else if(r.go||r.chev||r.url) right=CHEV;
  return `<button type="button" class="srow ${r.soon?'soon':''} ${r.danger?'danger':''}" data-act="${r.lg?'lang:'+r.lg:(r.act||'')}" data-go="${r.go||''}" data-url="${r.url||''}" ${r.soon?'data-soon="1"':''}>${ic}<span class="tx">${r.t}</span>${right}</button>`;
}
function batTip(){
  if(!IS_NATIVE||pref('bathint','0')==='1') return '';
  const can=typeof window.KotakNative?.openAppSettings==='function';
  return `<div class="bat"><div class="bat-h"><span class="bat-i">${ico('info')}</span><div><b>Не приходят уведомления?</b><p>На некоторых телефонах (Xiaomi, Redmi, Huawei) система закрывает приложение в фоне. Включи автозапуск и сними ограничение батареи.</p></div></div><div class="bat-b">${can?'<button type="button" class="bat-go" data-bat="go">Открыть настройки</button>':''}<button type="button" class="bat-x" data-bat="hide">Скрыть</button></div></div>`;
}
function renderPage(){
  const s=SETTINGS.find(x=>x.id===curPage); if(!s) return; $('sp-title').textContent=s.t;
  const head=s.about?`<div class="abt"><img decoding="async" src="logo-mark.png" alt="" width="90" height="87"><b>SPHERA</b><span class="muted">Версия ${APP_VERSION}</span></div>`:'';
  $('sp-body').innerHTML=s.custom?s.custom():head+'<div class="card2">'+s.rows.map(rowHtml).join('')+'</div>'+(s.extra?s.extra():'');
  if(s.after) s.after().catch(()=>{});
}
function openSettings(id){
  const s=SETTINGS.find(x=>x.id===id); if(!s) return;
  curPage=id; $('sp-title').textContent=s.t; renderPage(); if($('spage').hidden) openPage($('spage'));
}
let isAdm=false, admUsers=[], adminLog=[], tickets=[], admCh=null, admSeen=false;
function renderSettingsMain(){ $('settings-main').innerHTML='<div class="card2">'+SETTINGS.filter(s=>!s.hidden&&(!s.admin||isAdm)).map(s=>`<button type="button" class="srow" data-open="${s.id}"><span class="ic">${ico(s.i)}</span><span class="tx">${s.t}</span>${s.id==='lang'?`<span class="val">${LANGS[LANG]}</span>`:''}${CHEV}</button>`).join('')+'</div>'; }
renderSettingsMain();
/* v0.48.11: сообщения идут под панелями чата — меряем высоту шапки и поля ввода */
(function(){ const r=$('room'),h=$('room-head'),c=$('composer'),rb=$('reply-bar'); if(!r||!h||!c||!rb||!window.ResizeObserver) return;
  const upd=()=>{ r.style.setProperty('--hh',h.offsetHeight+'px'); r.style.setProperty('--ch',(c.offsetHeight+(rb.hidden?0:rb.offsetHeight))+'px'); };
  const ro=new ResizeObserver(upd); [h,c,rb].forEach(x=>ro.observe(x)); new MutationObserver(upd).observe(rb,{attributes:true,attributeFilter:['hidden']}); upd(); })();
$('settings-main').onclick=e=>{ const b=e.target.closest('[data-open]'); if(b) openSettings(b.dataset.open); };
$('sp-body').addEventListener('input',e=>{ const i=e.target.closest?.('[data-bcin]'); if(i){ ctOn(i.dataset.bcin); setPref(i.dataset.bcin,i.value); applyPrefs(); } const r=e.target.closest?.('[data-rng]'); if(r){ ctOn(r.dataset.rng); setPref(r.dataset.rng,r.value); applyPrefs(); const v=$('bop-v'); if(v) v.textContent=r.value+'%'; } });
const ctOn=k=>{ if(/^(ct_|bop)/.test(k)&&pref('theme','dark')!=='custom') setPref('theme','custom'); };
$('sp-body').addEventListener('change',e=>{ if(e.target.closest?.('[data-bcin]')) renderPage(); });
$('sp-body').onclick=async e=>{
  const bc=e.target.closest('[data-bc]'); if(bc){ ctOn(bc.dataset.bc); setPref(bc.dataset.bc,bc.dataset.v); applyPrefs(); return renderPage(); }
  if(e.target.closest('[data-ctuse]')){ setPref('theme',pref('theme','dark')==='custom'?'dark':'custom'); applyPrefs(); return renderPage(); }
  const qx=e.target.closest('[data-qrx]'); if(qx){ setPref('qrx',qx.dataset.qrx); return renderPage(); }
  const sp=e.target.closest('[data-sndp]'); if(sp){ const L=sp.dataset.sndp==='snd_ring'?SND_RING:SND_MSG; const x=L.find(z=>z.id===sp.dataset.v); if(x) playSeq(x.s); return; }
  const ss=e.target.closest('[data-snds]'); if(ss){ const L=ss.dataset.snds==='snd_ring'?SND_RING:SND_MSG; const x=L.find(z=>z.id===ss.dataset.v); setPref(ss.dataset.snds,ss.dataset.v); if(x) playSeq(x.s); return renderPage(); }
  const sg=e.target.closest('[data-seg]'); if(sg){ setPref(sg.dataset.seg,sg.dataset.v); applyPrefs(); return renderPage(); }
  const bt=e.target.closest('[data-bat]'); if(bt){ if(bt.dataset.bat==='hide'){ setPref('bathint','1'); return renderPage(); } try{ window.KotakNative.openAppSettings(); }catch(_){ toast('Открой Настройки → Приложения → SPHERA'); } return; }
  const wu=e.target.closest('[data-wpup]'); if(wu) return pickWallpaper();
  const wd=e.target.closest('[data-wpdel]'); if(wd){ try{ rmWp(localStorage.getItem('kotak_wpimg')); localStorage.removeItem('kotak_wpimg'); }catch(_){} queueSync(); ['wp','wpl'].forEach(k=>{ if(pref(k,'')==='custom') setPref(k,'none'); }); applyPrefs(); return renderPage(); }
  const wp=e.target.closest('[data-wp]'); if(wp){ setPref(pref('theme','dark')==='light'?'wpl':'wp',wp.dataset.wp); applyPrefs(); return renderPage(); }
  const mu=e.target.closest('[data-mute]'); if(mu){ const s=mutedSet(), id=mu.dataset.mute; s.has(id)?s.delete(id):s.add(id); setPref('muted',JSON.stringify([...s])); client.rpc('set_chat_mute',{conv:String(id),val:s.has(id)}).then(()=>{},()=>{}); return renderPage(); }
  const fb=e.target.closest('#fb-send'); if(fb){ return sendFeedback(fb); }
  const pv=e.target.closest('[data-pv]'); if(pv) return setPrivacy(pv.dataset.pv,pv.dataset.v);
  const ub=e.target.closest('[data-unblock]'); if(ub) return unblock(ub.dataset.unblock);
  const bk=e.target.closest('[data-block]'); if(bk) return blockUser(bk.dataset.block,bk);
  const tk=e.target.closest('[data-tk]'); if(tk) return ticketAct(tk.dataset.tk,tk.dataset.id,tk.dataset.name);
  const am=e.target.closest('[data-adm]'); if(am){ e.stopPropagation(); return admAct(am.dataset.adm,am.dataset.id,am.dataset.name,am.dataset.path); }
  const rpb=e.target.closest('[data-rp]'); if(rpb) return reportAct(rpb.dataset.rp,rpb.dataset.id,rpb.dataset.name);
  const b=e.target.closest('.srow'); if(!b) return;
  if(b.dataset.soon) return toast('Эта функция скоро появится');
  if(b.dataset.url) return window.open(b.dataset.url,'_blank','noopener');
  if(b.dataset.act==='owner-chat') return chatWithOwner();
  const a=b.dataset.act, g=b.dataset.go;
  if(g==='edit') return openEdit();
  if(g) return openSettings(g);
  if(a==='budget') return openBudget();
  if(a==='budsync') return bsSheet();
  if(a==='budfr') return bfSheet();
  if(a==='logout'){ if(!confirm('Выйти из аккаунта?')) return; document.querySelectorAll('.page').forEach(p=>p.hidden=true); pageDepth=0; return logout(); }
  if(a==='push'){ if(!IS_NATIVE&&!pushOn) return appPromo('web'); if(!pushAvail) return toast('Уведомления недоступны в этом браузере'); return togglePush(); }
  if(a==='classic'){ setPref('classic',pref('classic','0')==='1'?'0':'1'); applyPrefs(); return renderPage(); }
  if(a==='winter'){ setPref('winter',pref('winter','1')==='1'?'0':'1'); applyPrefs(); location.reload(); return; }
  if(a in SWD){ setPref(a,pref(a,SWD[a])==='1'?'0':'1'); if(a==='vib'&&pref('vib','1')==='1') navigator.vibrate?.(60); if(a==='snd'&&pref('snd','1')==='1') beep(); applyPrefs(); return renderPage(); }
  if(a==='diag') return runDiag();
  if(a==='adm-broadcast') return adminBroadcastUpdate();
  if(a&&a.startsWith('lang:')) return setLang(a.slice(5));
};
async function setLang(code){
  if(!LANGS[code]||code===LANG) return;
  setPref('lang',code);
  try{ if(me) await client.from('profiles').update({lang:code}).eq('id',me.id); }catch(e){}
  location.reload();
}
async function sendFeedback(btn){
  const text=($('fb-text').value||'').trim(); if(text.length<5) return toast('Напиши хотя бы пару слов');
  btn.disabled=true;
  try{
    const {error}=await client.from('feedback').insert({kind:btn.dataset.kind,text,app_version:APP_VERSION});
    if(error) throw error;
    toast('Спасибо, отправлено'); $('fb-text').value='';
  }catch(e){ toast('Не отправлено: '+(e.message||e)+(/feedback/.test(e.message||'')?' (выполни SQL из чата в Supabase)':'')); }
  finally{ btn.disabled=false; }
}

/* ---- v19: приватность, блокировки, поддержка, админ-панель owner ---- */
const PVL={privacy_status:{all:'Все',nobody:'Никто'},privacy_write:{all:'Все',replied:'Только после моего сообщения'}};
const sbUrl=p=>{ try{ return 'https://supabase.com/dashboard/project/'+new URL(cfg.SUPABASE_URL).hostname.split('.')[0]+p; }catch(e){ return 'https://supabase.com/dashboard'; } };
const dt=v=>v?new Date(v).toLocaleString(LC,{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const radioPage=(id,t,col,opts,note)=>({id,t,parent:'privacy',hidden:1,custom:()=>`<p class="tiny muted" style="padding:0 6px">${note}</p><div class="card2">`+opts.map(([k,n])=>`<button type="button" class="srow" data-pv="${col}" data-v="${k}"><span class="tx">${n}</span>${(me?.[col]||'all')===k?CHECK:''}</button>`).join('')+'</div>'});
const uRow=(u,btn)=>`<div class="srow">${avatar(u.display_name||u.username,false,u.avatar_url)}<span class="tx">${esc(u.display_name||u.username)}<small class="muted">@${esc(u.username)}</small></span>${btn}</div>`;
const msg0=t=>`<p class="muted" style="padding:18px">${t}</p>`;
const nameById=id=>{ const u=admUsers.find(x=>x.id===id); return u?'@'+u.username:(id===me?.id?'@'+me.username:String(id).slice(0,8)); };
SETTINGS.push(
 radioPage('pv-status','Видимость статуса','privacy_status',[['all','Все'],['nobody','Никто']],'Если выбрано «Никто», другие не увидят твоё «в сети» и «печатает…». Ты сам тоже не будешь отображаться онлайн для других.'),
 radioPage('pv-write','Кто может писать','privacy_write',[['all','Все'],['replied','Только после моего сообщения']],'«Только после моего сообщения»: в личных чатах тебе смогут отвечать, но новые чужие чаты не смогут написать первыми. Проверяется на сервере. Группы не затрагиваются.'),
 {id:'sessions',t:'Активные сеансы',parent:'privacy',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Устройства, на которых открыт твой аккаунт. «Завершить» выйдет из аккаунта на этом устройстве.</p><div class="card2" id="ss-box">'+msg0('Загружаю…')+'</div><button type="button" class="primary" id="ss-all" style="margin-top:14px;width:100%">Завершить все остальные</button>',after:async()=>{ await sessRender(); const bx=$('ss-box'); bx.onclick=async e=>{ const b=e.target.closest('[data-k]'); if(!b) return; await client.from('device_sessions').update({revoked:true}).eq('id',b.dataset.k); sessRender(); toast('Сеанс завершён'); }; $('ss-all').onclick=async()=>{ if(!confirm('Завершить все остальные сеансы?')) return; await client.from('device_sessions').update({revoked:true}).neq('id',devId()); sessRender(); toast('Готово'); }; }},
 {id:'hidchats',t:'Скрытые чаты',parent:'privacy',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Скрытые чаты пропадают из списка и открываются только по коду. Скрыть чат: удержи его в списке и выбери «Скрыть чат».</p><div class="card2" id="hc-box" style="padding:14px"></div>',after:async()=>{ hcUnlocked=false; hcRender(); }},
 {id:'mystatus',t:'Статус',parent:'account',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Короткий статус увидят собеседники под твоим именем в чате.</p><div class="card2" id="st-box" style="padding:14px">'+stForm()+'</div>',after:async()=>{ stBind(); }},
 {id:'blocklist',t:'Чёрный список',parent:'privacy',hidden:1,custom:()=>'<div class="card2" id="bl-box">'+msg0('Загружаю…')+'</div>',after:async()=>{
   const {data:bl,error}=await client.from('blocks').select('blocked_id').eq('blocker_id',me.id); const b=$('bl-box'); if(!b||curPage!=='blocklist') return;
   if(error){ b.innerHTML=msg0('Не загрузилось: '+esc(error.message)); return; }
   if(!bl.length){ b.innerHTML=msg0('Список пуст.'); return; }
   const {data:ps}=await client.from('profiles').select('id,username,display_name,avatar_url').in('id',bl.map(x=>x.blocked_id)); if(curPage!=='blocklist') return;
   b.innerHTML=(ps||[]).map(u=>uRow(u,`<button type="button" class="go" data-unblock="${u.id}">Разблокировать</button>`)).join('');
 }},
 {id:'blockuser',t:'Блокировка пользователей',parent:'privacy',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Заблокированный не сможет писать тебе в личку, а ты ему, пока не разблокируешь. В группах блок не действует.</p><label class="fld"><span>Username</span><input id="bl-q" placeholder="@username" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="card2" id="bl-res">'+msg0('Введи минимум 2 символа.')+'</div>'},
 {id:'policy',t:'Политика конфиденциальности',parent:'about',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Обновлено: 28 ноября 2026</p><div class="card2 pol">'+POLICY.map(([h,t])=>`<h4>${h}</h4><p>${t}</p>`).join('')+'</div>'},
 {id:'support',t:'Поддержка',parent:'about',hidden:1,rows:[{t:'Написать владельцу в SPHERA',i:'chat',act:'owner-chat'},{t:'Telegram-канал SPHERA',i:'help',url:'https://t.me/kotak_app'},{t:'Telegram @parabellumkz',i:'help',url:'https://t.me/parabellumkz'},{t:'Сообщить об ошибке',i:'info',go:'fb-bug'},{t:'Предложить улучшение',i:'info',go:'fb-idea'}]},
 {id:'admin',t:'Админ-панель',i:'shield',admin:1,rows:[{t:'Пользователи',i:'user',go:'adm-users'},{t:'Онлайн и лог',i:'info',go:'adm-live'},{t:'Жалобы',i:'shield',go:'adm-reports',vf:()=>{ const n=reportsList.filter(t=>t.status!=='done').length; return n?'Новых: '+n:''; }},{t:'Обращения в поддержку',i:'help',go:'adm-tickets',vf:()=>{ const n=tickets.filter(t=>t.status!=='done').length; return n?'Новых: '+n:''; }},{t:'Стикеры (модерация)',i:'shield',go:'adm-stk'},{t:'Объявить об обновлении (всем)',i:'shield',act:'adm-broadcast'},{t:'SQL Editor (Supabase)',i:'db',url:sbUrl('/sql/new')},{t:'Table Editor',i:'db',url:sbUrl('/editor')},{t:'Auth → Users',i:'db',url:sbUrl('/auth/users')},{t:'Проект Supabase',i:'db',url:sbUrl('')}]},
 {id:'adm-users',t:'Пользователи',parent:'admin',hidden:1,custom:()=>'<p class="tiny muted" style="padding:0 6px">Пароли в Supabase хранятся только в виде необратимого хеша: посмотреть их нельзя, приложение их не получает. Сбросить пароль можно в Supabase → Authentication → Users.</p><div class="card2" id="adm-box">'+msg0('Загружаю…')+'</div>',after:async()=>{
   let err=''; try{ await loadAdmUsers(); }catch(e){ err=e.message||String(e); } const b=$('adm-box'); if(!b||curPage!=='adm-users') return;
   b.innerHTML=err?msg0('Ошибка: '+esc(err)+'. Выполнены ли SQL и добавлен ли owner в app_admins?'):`<div class="srow"><span class="tx">Всего аккаунтов</span><span class="val">${admUsers.length}</span></div>`+admUsers.map(u=>`<div class="srow"><span class="tx">${esc(u.display_name||u.username)} ${online.has(u.id)?'<i class="ond"></i>':''}<small class="muted">@${esc(u.username)}${u.banned?' · ЗАБЛОКИРОВАН':''} · рег. ${dt(u.created_at)} · вход ${dt(u.last_sign_in_at)}</small></span>${u.id===me.id?'':`<span class="tka"><button type="button" data-adm="chat" data-id="${u.id}" data-name="${esc(u.display_name||u.username)}">Написать</button><button type="button" data-adm="ban" data-id="${u.id}">${u.banned?'Разбан':'Бан'}</button></span>`}</div>`).join('');
 }},
 {id:'adm-live',t:'Онлайн и лог',parent:'admin',hidden:1,custom:()=>`<div class="card2"><div class="srow"><span class="tx">Сейчас онлайн</span><span class="val">${online.size}</span></div>`+[...online].map(id=>`<div class="srow"><span class="tx">${esc(nameById(id))}</span><i class="ond"></i></div>`).join('')+'</div><p class="tiny muted" style="padding:0 6px">Лог за текущий сеанс: входы и выходы, регистрации, обращения. Текст переписок не показывается.</p><div class="card2">'+(adminLog.map(l=>`<div class="srow"><span class="tx">${esc(l.text)}<small class="muted">${new Date(l.t).toLocaleTimeString(LC)}</small></span></div>`).join('')||msg0('Пока пусто.'))+'</div>'},
 {id:'adm-reports',t:'Жалобы',parent:'admin',hidden:1,custom:()=>'<div id="rp-box">'+reportsHtml()+'</div>',after:async()=>{ try{ await loadReports(); }catch(e){ const b=$('rp-box'); if(b) b.innerHTML='<div class="card2">'+msg0('Ошибка: '+esc(sqlErr(e)))+'</div>'; return; } const b=$('rp-box'); if(b&&curPage==='adm-reports') b.innerHTML=reportsHtml(); }},
 {id:'adm-tickets',t:'Обращения',parent:'admin',hidden:1,custom:()=>'<div id="tk-box">'+ticketsHtml()+'</div>',after:async()=>{ try{ await loadTickets(); }catch(e){ const b=$('tk-box'); if(b) b.innerHTML='<div class="card2">'+msg0('Ошибка: '+esc(e.message||e))+'</div>'; return; } const b=$('tk-box'); if(b&&curPage==='adm-tickets') b.innerHTML=ticketsHtml(); }},
 {id:'adm-stk',t:'Стикеры (модерация)',parent:'admin',hidden:1,custom:()=>'<div id="as-box">'+msg0('Загружаю…')+'</div>',after:async()=>{
   const b=()=>$('as-box'); let rows;
   try{ const {data,error}=await client.from('stickers').select('id,user_id,path').order('id',{ascending:false}).limit(200); if(error) throw error; rows=data||[]; }catch(e){ if(b()) b().innerHTML=msg0('Ошибка: '+esc(sqlErr(e))); return; }
   if(!b()||curPage!=='adm-stk') return;
   b().innerHTML=rows.length?'<p class="tiny muted" style="padding:0 6px">Нажми на стикер, чтобы удалить его у всех.</p><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:8px">'+rows.map(s=>`<button type="button" data-adm="stk-del" data-id="${s.id}" data-path="${esc(s.path)}" style="background:none;border:0;padding:0;text-align:center"><img decoding="async" src="${esc(stkUrl(s.path))}" alt="" loading="lazy" style="width:100%;border-radius:10px"><small class="muted">${esc(nameById(s.user_id))}</small></button>`).join('')+'</div>':msg0('Стикеров пока нет.');
 }}
);
function ticketsHtml(){
  if(!tickets.length) return '<div class="card2">'+msg0('Обращений пока нет.')+'</div>';
  return tickets.map(t=>{ const n=t.u?(t.u.display_name||t.u.username):'аноним'; return `<div class="card2 tk ${t.status==='done'?'done':''}"><div class="tkh"><span class="pill">${t.kind==='bug'?'Ошибка':'Идея'}</span><b>${esc(n)}${t.u?' @'+esc(t.u.username):''}</b><span class="muted small">${dt(t.created_at)}</span></div><p>${esc(t.text)}</p><div class="tka"><button type="button" data-tk="chat" data-id="${t.user_id}" data-name="${esc(n)}">Написать</button><button type="button" data-tk="done" data-id="${t.id}">${t.status==='done'?'Вернуть':'Готово'}</button><button type="button" data-tk="del" data-id="${t.id}">Удалить</button></div></div>`; }).join('');
}
async function loadAdmUsers(){ const {data,error}=await client.rpc('admin_users'); if(error) throw error; const {data:bp}=await client.from('profiles').select('id').eq('banned',true); const bs=new Set((bp||[]).map(x=>x.id)); admUsers=(data||[]).map(u=>({...u,banned:bs.has(u.id)})); return admUsers; }
async function admAct(k,id,name,path){
  try{
    if(k==='chat') return ticketAct('chat',id,name);
    if(k==='ban'){ const u=admUsers.find(x=>x.id===id); const v=!u?.banned; if(!confirm((v?'Заблокировать ':'Разблокировать ')+'@'+(u?.username||'')+'?')) return; const {error}=await client.rpc('admin_set_ban',{uid:id,val:v}); if(error) throw error; logA((v?'Бан: @':'Разбан: @')+(u?.username||id)); await loadAdmUsers(); return renderPage(); }
    if(k==='stk-del'){ if(!confirm('Удалить стикер у всех?')) return; const {error}=await client.from('stickers').delete().eq('id',id); if(error) throw error; client.storage.from('stickers').remove([path]).catch(()=>{}); stkShared=stkShared.filter(x=>String(x.id)!==String(id)); return renderPage(); }
  }catch(e){ toast(sqlErr(e)); }
}
async function loadTickets(){
  const {data,error}=await client.from('feedback').select('*').order('created_at',{ascending:false}).limit(100); if(error) throw error;
  const ids=[...new Set((data||[]).map(x=>x.user_id))], names={};
  if(ids.length){ const {data:ps}=await client.from('profiles').select('id,username,display_name').in('id',ids); (ps||[]).forEach(p=>names[p.id]=p); }
  tickets=(data||[]).map(x=>({...x,u:names[x.user_id]})); return tickets;
}
function closeAllPages(){ document.querySelectorAll('.page').forEach(p=>p.hidden=true); pageDepth=0; }
async function ticketAct(a,id,name){
  try{
    if(a==='chat'){ closeAllPages(); return startDirectChat(id,name); }
    if(a==='done'){ const t=tickets.find(x=>String(x.id)===String(id)); const {error}=await client.from('feedback').update({status:t?.status==='done'?'new':'done'}).eq('id',id); if(error) throw error; }
    if(a==='del'){ if(!confirm('Удалить обращение?')) return; const {error}=await client.from('feedback').delete().eq('id',id); if(error) throw error; }
    await loadTickets(); renderPage();
  }catch(e){ toast('Обращение: '+(e.message||e)); }
}
function logA(text){ adminLog.unshift({t:Date.now(),text}); adminLog.length=Math.min(adminLog.length,100); if(!$('spage').hidden&&curPage==='adm-live') renderPage(); }
function logPresence(prev){
  if(!prev.size&&!admSeen){ admSeen=true; return; } admSeen=true;
  online.forEach(id=>{ if(!prev.has(id)) logA('+ '+nameById(id)+' в сети'); });
  prev.forEach(id=>{ if(!online.has(id)) logA('- '+nameById(id)+' вышел'); });
}
function startAdminLog(){
  if(admCh||!isAdm) return;
  admCh=client.channel('admin-log')
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'profiles'},p=>{ logA('Новый: регистрация @'+(p.new.username||'?')); loadAdmUsers().catch(()=>{}); })
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'feedback'},p=>{ logA('Обращение: '+(p.new.kind==='bug'?'ошибка':'идея')); toast('Новое обращение в поддержку'); loadTickets().then(renderPageIf).catch(()=>{}); })
   .subscribe();
}
async function checkAdmin(){
  if(!me||me.username!=='owner') return;
  try{ const {data,error}=await client.rpc('is_admin'); if(error||!data) return;
    isAdm=true; renderSettingsMain(); await loadAdmUsers().catch(()=>{}); loadTickets().then(renderPageIf).catch(()=>{}); startAdminLog();
  }catch(e){}
}
async function chatWithOwner(){
  const {data,error}=await client.from('profiles').select('id,username,display_name').eq('username','owner').maybeSingle();
  if(error||!data) return toast('Аккаунт owner не найден');
  if(data.id===me.id) return toast('Это твой аккаунт');
  closeAllPages(); startDirectChat(data.id,data.display_name||data.username);
}
async function setPrivacy(col,v){
  const {error}=await client.from('profiles').update({[col]:v}).eq('id',me.id);
  if(error) return toast('Не сохранено: '+error.message+' (выполни SQL из чата в Supabase)');
  me[col]=v; if(col==='privacy_status') applyStatusVisibility(); renderPage();
}
function applyStatusVisibility(){ if(!pres) return; if(me.privacy_status==='nobody') pres.untrack(); else pres.track({typing_in:null}); }
async function blockUser(id,btn){
  const {error}=await client.from('blocks').insert({blocker_id:me.id,blocked_id:id});
  if(error&&error.code!=='23505') return toast('Не заблокирован: '+error.message+' (выполни SQL из чата в Supabase)');
  toast('Пользователь заблокирован'); if(btn){ btn.textContent='Заблокирован'; btn.disabled=true; }
}
async function unblock(id){ const {error}=await client.from('blocks').delete().eq('blocker_id',me.id).eq('blocked_id',id); if(error) return toast(error.message); toast('Разблокирован'); renderPage(); }
let blTimer=null;
$('sp-body').oninput=e=>{
  if(e.target.id!=='bl-q') return; const el=e.target; clearTimeout(blTimer);
  blTimer=setTimeout(async()=>{
    const q=el.value.trim().replace(/^@/,'').toLowerCase(), box=$('bl-res'); if(!box) return;
    if(q.length<2){ box.innerHTML=msg0('Введи минимум 2 символа.'); return; }
    const {data,error}=await client.from('profiles').select('id,username,display_name,avatar_url').ilike('username',`%${q}%`).neq('id',me.id).limit(15);
    if(!$('bl-res')||q!==el.value.trim().replace(/^@/,'').toLowerCase()) return;
    box.innerHTML=error?msg0(esc(error.message)):((data||[]).map(u=>uRow(u,`<button type="button" class="go" data-block="${u.id}">Заблокировать</button>`)).join('')||msg0('Не найдено.'));
  },300);
};
$('sp-back').onclick=()=>{ const s=SETTINGS.find(x=>x.id===curPage); if(s?.parent&&!$('spage').hidden) openSettings(s.parent); else closePage(); }; $('ep-back').onclick=closePage;

/* профиль */
const setHint=(t,c)=>{ const h=$('ed-hint'); h.textContent=t; h.className='hint '+(c||''); };
function openEdit(){
  $('ed-name').value=me.display_name||''; $('ed-user').value=me.username; $('ed-bio').value=me.bio||'';
  edUserOk=true; setHint(''); openPage($('epage'));
}
function checkUsername(){
  const v=$('ed-user').value.trim().toLowerCase(); clearTimeout(edTimer);
  if(v===me.username){ edUserOk=true; return setHint(''); }
  edUserOk=false;
  if(!validUsername(v)) return setHint('3–24 символа: a–z, 0–9 и _','bad');
  setHint('Проверяю…');
  edTimer=setTimeout(async()=>{
    const {data,error}=await client.from('profiles').select('id').eq('username',v).neq('id',me.id).maybeSingle();
    if($('ed-user').value.trim().toLowerCase()!==v) return;
    if(error) return setHint('Не удалось проверить: '+error.message,'bad');
    edUserOk=!data; setHint(data?'@'+v+' уже занят':'@'+v+' свободен',data?'bad':'ok');
  },400);
}
async function saveProfileEdit(){
  const uname=$('ed-user').value.trim().toLowerCase(), name=$('ed-name').value.trim().slice(0,40), bio=$('ed-bio').value.trim().slice(0,200);
  const changedU=uname!==me.username;
  if(changedU&&!edUserOk) return toast('Проверь username');
  $('ed-save').disabled=true;
  try{
    if(changedU){
      // вход идёт по username → email, поэтому сначала меняем email входа; если сервер не применил — ничего не трогаем
      const {data,error}=await client.auth.updateUser({email:usernameEmail(uname)});
      if(error) throw error;
      if((data?.user?.email||'').toLowerCase()!==usernameEmail(uname)) throw new Error('смена username пока недоступна (сервер требует подтверждение email)');
    }
    const upd={display_name:name||uname,bio:bio||null}; if(changedU) upd.username=uname;
    const {error}=await client.from('profiles').update(upd).eq('id',me.id);
    if(error){ if(changedU) await client.auth.updateUser({email:usernameEmail(me.username)}).catch(()=>{}); throw error; }
    Object.assign(me,upd); paintMe(); loadChats().catch(()=>{}); toast('Профиль сохранён'); closePage();
  }catch(e){ toast('Профиль: '+(e.message||e)); }
  finally{ $('ed-save').disabled=false; }
}
$('ed-user').oninput=checkUsername; $('ed-save').onclick=saveProfileEdit; $('p-edit').onclick=openEdit;
$('pav').onclick=()=>{ $('av-sheet').hidden=false; };
$('av-change').onclick=()=>{ $('av-sheet').hidden=true; $('av-file').click(); };
$('av-view').onclick=()=>{ $('av-sheet').hidden=true; if(!me?.avatar_url) return; $('lb-body').innerHTML=`<img decoding="async" src="${esc(me.avatar_url)}" alt="Фото профиля">`; $('lb').hidden=false; };
$('av-remove').onclick=()=>{ $('av-sheet').hidden=true; removeAvatar(); };
$('av-close').onclick=()=>{ $('av-sheet').hidden=true; };
$('av-sheet').onclick=e=>{ if(e.target===$('av-sheet')) $('av-sheet').hidden=true; };
/* ---- v23: истории (24 часа) + архив (15 дней) ---- */
let myStories=[], stTab='pub', stFile=null, stView=null; const urlStories=new Map();
const DAY=864e5, ARCH=15*DAY;
const stBgs=['linear-gradient(145deg,#168bff,#5b2bd6)','linear-gradient(145deg,#ff6b9d,#f0780f)','linear-gradient(145deg,#2fe0b0,#0b6fa8)','linear-gradient(145deg,#a06bff,#d02a6a)'];
async function storyUrl(path){
  const c=urlStories.get(path); if(c&&c.exp>Date.now()) return c.url;
  const {data,error}=await client.storage.from('stories').createSignedUrl(path,3600); if(error) throw error;
  urlStories.set(path,{url:data.signedUrl,exp:Date.now()+3300000}); return data.signedUrl;
}
const stAge=x=>Date.now()-new Date(x.created_at).getTime();
const stLeft=x=>{ const h=Math.max(1,Math.ceil((DAY-stAge(x))/36e5)); return 'ещё '+h+' ч'; };
const stWhen=x=>new Date(x.created_at).toLocaleDateString(LC,{day:'numeric',month:'short'});
async function loadMyStories(){
  if(!me||!client) return;
  const {data,error}=await client.from('stories').select('*').eq('user_id',me.id).order('created_at',{ascending:false});
  if(error){ myStories=[]; renderStories(error.message); return; }
  myStories=(data||[]).filter(x=>stAge(x)<ARCH); renderStories(); cleanupStories().catch(()=>{});
}
function renderStories(err){
  const act=myStories.filter(x=>stAge(x)<DAY), arc=myStories.filter(x=>stAge(x)>=DAY), list=stTab==='arc'?arc:act;
  $('pe-t').textContent=err?'Истории недоступны':stTab==='arc'?'Архив пуст':'Нет активной истории';
  $('pe-s').textContent=err?'Нужно выполнить SQL для историй ('+err+')':stTab==='arc'?'Здесь ваши истории хранятся 15 дней':'История видна друзьям 24 часа, потом попадает в архив';
  document.querySelector('.pempty').hidden=!!list.length&&!err;
  $('p-add').hidden=stTab==='arc'||!!err; $('p-add').textContent='+ Добавить историю';
  $('st-grid').innerHTML=list.map((x,i)=>`<button type="button" class="stt" data-i="${i}">${x.kind==='text'?`<div class="stx" style="background:${stBg(x.bg)}">${esc((x.text||'').slice(0,80))}</div>`:`<div class="stm" data-path="${esc(x.media_path)}" data-k="${x.kind}"></div>${x.kind==='video'?'<i class="stp"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></i>':''}`}<small>${stTab==='arc'?stWhen(x):stLeft(x)}</small></button>`).join('');
  $('st-grid')._list=list; $('me-av').classList.toggle('st-new',act.length>0);
  $('st-grid').querySelectorAll('.stm').forEach(async el=>{ try{ const u=await storyUrl(el.dataset.path); if(el.dataset.k==='video'){ el.innerHTML=`<video muted playsinline preload="metadata" src="${esc(u)}#t=0.1"></video>`; } else el.style.backgroundImage=`url("${u}")`; }catch(e){} });
}
$('ptabs').onclick=e=>{
  const b=e.target.closest('[data-p]'); if(!b) return; stTab=b.dataset.p==='arc'?'arc':'pub';
  document.querySelectorAll('#ptabs button').forEach(x=>x.classList.toggle('on',x===b)); renderStories();
};
$('st-grid').onclick=e=>{ const b=e.target.closest('.stt'); if(!b) return; openStory($('st-grid')._list,+b.dataset.i); };
function openStory(list,i,opts){
  if(!list?.length) return; stView={list,i,name:opts?.name||(me.display_name||me.username),own:opts?.own!==false};
  let ov=document.getElementById('sv'); if(!ov){ ov=document.createElement('div'); ov.id='sv'; ov.className='sv'; ov.onclick=svClick; document.body.appendChild(ov); }
  ov.hidden=false; renderStoryView();
}
function closeStoryCore(){ stStopAud(stView); const ov=document.getElementById('sv'); if(ov){ ov.querySelectorAll('video').forEach(v=>v.pause()); ov.hidden=true; ov.innerHTML=''; } stView=null; renderChats(); }
function renderStoryView(){
  const ov=document.getElementById('sv'); if(!ov||!stView) return; const {list,i}=stView, x=list[i]; markSeen(x.id);
  const prog=list.map((_,k)=>`<i class="${k<i?'d':k===i?'c':''}"></i>`).join('');
  const body=x.kind==='text'?`<div class="svt" style="background:${stBg(x.bg)}"><p>${esc(x.text||'')}</p></div>`:`<div class="svm" id="sv-m"></div>${x.text?`<div class="svc">${esc(x.text)}</div>`:''}`;
  ov.innerHTML=`<div class="svp">${prog}</div><div class="svh"><b>${esc(stView.name)}</b><span>${stAge(x)<DAY?stLeft(x):stWhen(x)}</span>${stView.own?`<button type="button" data-sv="del" aria-label="Удалить">${icn('trash')}</button>`:''}<button type="button" data-sv="close" aria-label="Закрыть">${icn('close')}</button></div>${body}`;
  if(x.kind!=='text') storyUrl(x.media_path).then(u=>{ const m=document.getElementById('sv-m'); if(!m||stView?.list[stView.i]!==x) return; m.innerHTML=x.kind==='video'?`<video src="${esc(u)}" controls autoplay playsinline></video>`:`<img decoding="async" src="${esc(u)}" alt="История">`; }).catch(()=>{ const m=document.getElementById('sv-m'); if(m) m.textContent='Файл недоступен'; });
}
function svClick(e){
  const a=e.target.closest('[data-sv]');
  if(a){ if(a.dataset.sv==='close') return closeStory(); if(a.dataset.sv==='del') return deleteStory(); }
  if(e.target.closest('video')) return;
  const r=e.currentTarget.getBoundingClientRect(), left=(e.clientX-r.left)<r.width*.35;
  if(left){ if(stView.i>0){ stView.i--; renderStoryView(); } } else if(stView.i<stView.list.length-1){ stView.i++; renderStoryView(); } else closeStory();
}
async function deleteStory(){
  const x=stView?.list[stView.i]; if(!x||!stView.own||!confirm('Удалить эту историю?')) return;
  try{
    const {error}=await client.from('stories').delete().eq('id',x.id); if(error) throw error;
    if(x.media_path) client.storage.from('stories').remove([x.media_path]).catch(()=>{});
    if(x.music_path) client.storage.from('stories').remove([x.music_path]).catch(()=>{});
    closeStory(); lastStories=0; await loadMyStories(); loadStoriesMap().catch(()=>{}); toast('История удалена');
  }catch(e){ toast('Не удалилось: '+(e.message||e)); }
}
async function cleanupStories(){
  const cut=new Date(Date.now()-ARCH).toISOString();
  const {data}=await client.from('stories').select('*').eq('user_id',me.id).lt('created_at',cut).limit(50);
  if(!data?.length) return;
  const paths=data.flatMap(x=>[x.media_path,x.media_path&&x.kind==='video'?stPosterOf(x.media_path):null,x.music_path]).filter(Boolean);
  if(paths.length) await client.storage.from('stories').remove(paths);
  await client.from('stories').delete().in('id',data.map(x=>x.id));
}
function openStoryNew(){
  stFile=null; document.getElementById('stn')?.remove();
  const d=document.createElement('div'); d.id='stn'; d.className='own-ov';
  d.innerHTML=`<div class="own-card stn-card" role="dialog"><h3>Новая история</h3><textarea id="stn-text" maxlength="200" rows="3" placeholder="Текст или подпись (до 200 символов)"></textarea><button type="button" class="own-btn" data-n="file">${icn('photo')}Фото или видео</button><p class="muted small" id="stn-file">Файл не выбран. Можно опубликовать только текст.</p><button type="button" class="own-btn pri" data-n="go">Опубликовать</button><button type="button" class="own-btn" data-n="x">Отмена</button><input type="file" id="stn-in" accept="image/*,video/*" hidden></div>`;
  d.onclick=e=>{ const a=e.target.closest('[data-n]'); if(a?.dataset.n==='file') $('stn-in').click(); else if(a?.dataset.n==='go') publishStory(a); else if(a?.dataset.n==='x'||e.target===d) d.remove(); };
  document.body.appendChild(d);
  $('stn-in').onchange=e=>{ const f=e.target.files[0]; if(!f) return; if(!f.type.startsWith('image/')&&!f.type.startsWith('video/')) return toast('Только фото или видео'); if(f.type.startsWith('video/')&&f.size>25*1024*1024) return toast('Видео больше 25 МБ. Выберите покороче.'); stFile=f; $('stn-file').textContent='Выбрано: '+(f.name||'файл'); };
}
async function publishStory(btn){
  const text=$('stn-text').value.trim(), f=stFile; if(!text&&!f) return toast('Напишите текст или выберите фото/видео');
  btn.disabled=true; toast('Публикую…'); let path=null;
  try{
    const row={user_id:me.id,kind:'text',text:text||null,bg:stBgs[Math.floor(Math.random()*stBgs.length)]};
    if(f){
      const isImg=f.type.startsWith('image/'); let blob=f, type=f.type, ext;
      if(isImg){ blob=await resizeJpeg(f); type='image/jpeg'; ext='jpg'; } else ext=((f.name||'').split('.').pop()||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'mp4';
      path=`${me.id}/${Date.now()}.${ext}`;
      const up=await client.storage.from('stories').upload(path,blob,{contentType:type}); if(up.error) throw up.error;
      row.kind=isImg?'image':'video'; row.media_path=path; row.bg=null;
    }
    const {error}=await client.from('stories').insert(row); if(error) throw error;
    document.getElementById('stn')?.remove(); stTab='pub';
    document.querySelectorAll('#ptabs button').forEach(x=>x.classList.toggle('on',x.dataset.p==='pub'));
    lastStories=0; await loadMyStories(); loadStoriesMap().catch(()=>{}); toast('История опубликована');
  }catch(e){ if(path) client.storage.from('stories').remove([path]).catch(()=>{}); toast('Не опубликовано: '+(e.message||e)); btn.disabled=false; }
}
$('p-add').onclick=openStoryNew;
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&stView) closeStory(); });

(async()=>{
  try {
  if(!client) { $('auth-error').textContent='Supabase не загрузился. Проверь интернет-соединение.'; return; }
  checkUpdate(); document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') checkUpdate(); });
  try { await loadSession(); updatePushBtn().catch(()=>{}).then(()=>setTimeout(promoCheck,900)); handleNativeIntent(); } catch(error) { toast(error.message||'Ошибка загрузки аккаунта'); }
  client.auth.onAuthStateChange((_event,_ses)=>{ if(_event!=='SIGNED_OUT') nativeSess(); if(_event==='TOKEN_REFRESHED') accStore(_ses); if(_event==='SIGNED_OUT'){ $('app').hidden=true; $('auth-wrap').hidden=false; accAuthRender(); } else if(_event==='SIGNED_IN') setTimeout(promoCheck,2500); });
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
  } finally { $('boot').hidden=true; try{ window.Capacitor?.Plugins?.SplashScreen?.hide(); }catch(e){} }
})();

/* ---- v0.38: клавиатура не перекрывает чат ---- */
(function(){ const vv=window.visualViewport; if(!vv) return; let last=0;
  const fit=()=>{ const app=document.querySelector('.app'); if(!app) return; const h=Math.round(vv.height), kb=window.innerHeight-h>120;
    app.style.height=kb?h+'px':''; document.documentElement.classList.toggle('kb-open',kb); if(kb) window.scrollTo(0,0);
    if(kb||last){ const m=document.getElementById('msgs'); if(m) requestAnimationFrame(()=>{ m.scrollTop=m.scrollHeight; }); } last=kb?1:0; };
  vv.addEventListener('resize',fit); vv.addEventListener('scroll',()=>{ if(document.documentElement.classList.contains('kb-open')) window.scrollTo(0,0); });
  document.addEventListener('focusin',e=>{ if(e.target.id==='text') setTimeout(fit,250); });
})();

/* ---- v0.40: исчезающие сообщения, одноразовые медиа, защита от скриншотов ---- */
const TTLS=[[0,'Выключено'],[10,'10 секунд'],[60,'1 минута'],[3600,'1 час'],[86400,'1 день'],[604800,'1 неделя']];
const ttlLabel=n=>(TTLS.find(x=>x[0]===n)||[0,n?n+' с':'Выключено'])[1];
let secRoom=false, secView=false, onceBusy=false, purgeT=0;
function applySecure(){
  const on=secRoom||secView, de=document.documentElement; de.classList.toggle('secure',on);
  try{ if(typeof window.KotakNative?.secure==='function') window.KotakNative.secure(on); }catch(e){}
  const wm=$('sec-wm'); if(!wm) return;
  if(on){ const u=String(me?.username||'user').replace(/[^\w.-]/g,''); const svg=`<svg xmlns='http://www.w3.org/2000/svg' width='230' height='150'><text x='115' y='80' text-anchor='middle' transform='rotate(-24 115 75)' fill='white' fill-opacity='0.08' font-size='16' font-family='sans-serif'>@${u}</text></svg>`; wm.style.backgroundImage=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`; wm.hidden=false; } else { wm.hidden=true; $('sec-cover').hidden=true; }
}
const secCover=on=>{ const c=$('sec-cover'); if(c) c.hidden=!(on&&document.documentElement.classList.contains('secure')); };
document.addEventListener('visibilitychange',()=>secCover(document.hidden));
window.addEventListener('pagehide',()=>secCover(true)); window.addEventListener('pageshow',()=>secCover(document.hidden));
document.addEventListener('keydown',e=>{ if(document.documentElement.classList.contains('secure')&&(e.key==='PrintScreen'||(e.key.toLowerCase()==='s'&&e.shiftKey&&(e.metaKey||e.ctrlKey)))){ secCover(true); try{ navigator.clipboard.writeText(''); }catch(_){} setTimeout(()=>secCover(document.hidden),1800); } });
document.addEventListener('contextmenu',e=>{ if(document.documentElement.classList.contains('secure')&&e.target.closest?.('img,video,.msgs,.once-v')) e.preventDefault(); });
document.addEventListener('dragstart',e=>{ if(document.documentElement.classList.contains('secure')) e.preventDefault(); });

function updateFlagChip(){ const ch=$('flag-chip'); if(!ch) return; const c=current?currentChat():null;
  if(!c||(!c.ttl&&!c.secure)){ ch.hidden=true; return; }
  ch.innerHTML=(c.ttl?`<span>${icn('timer')}${esc(ttlLabel(c.ttl))}</span>`:'')+(c.secure?`<span>${icn('shield')}Защита</span>`:''); ch.hidden=false; }
$('flag-chip').onclick=()=>openFlagSheet('ttl');
function cardFlags(){ const c=currentChat(); if(!c) return;
  $('card-info').insertAdjacentHTML('beforeend',`<button type="button" class="irow act" data-cs="ttl"><div>${icn('timer')}Исчезающие сообщения</div><small>${esc(ttlLabel(c.ttl||0))}</small></button><button type="button" class="irow act" data-cs="sec"><div>${icn('shield')}Защита от скриншотов</div><small>${c.secure?'Включена':'Выключена'}</small></button>`); }
$('card-info').addEventListener('click',e=>{ const b=e.target.closest('[data-cs]'); if(b) openFlagSheet(b.dataset.cs); });
function openFlagSheet(kind){
  const c=currentChat(); if(!c) return; document.getElementById('fl-sheet')?.remove();
  const ttl=kind==='ttl', cur=ttl?(c.ttl||0):(c.secure?1:0), opts=ttl?TTLS:[[0,'Выключена'],[1,'Включена']];
  const d=document.createElement('div'); d.className='sheet'; d.id='fl-sheet';
  d.innerHTML=`<div class="sheet-body fl"><h4>${ttl?'Исчезающие сообщения':'Защита от скриншотов'}</h4><p>${ttl?'Новые сообщения в этом чате будут автоматически удаляться через выбранное время.':'Блокирует скриншоты и запись экрана в приложении для Android, размывает чат при сворачивании и добавляет водяной знак. В браузере защита неполная.'}</p>${opts.map(o=>`<button type="button" data-v="${o[0]}" class="${o[0]===cur?'cur':''}">${o[1]}${o[0]===cur?icn('close').replace('<path d="M6 6l12 12M18 6L6 18"/>','<path d="M5 12.5l4.5 4.5L19 7.5"/>'):''}</button>`).join('')}</div>`;
  d.onclick=async e=>{ if(e.target===d){ d.remove(); return; } const b=e.target.closest('[data-v]'); if(!b) return;
    const v=Number(b.dataset.v), nt=ttl?v:(c.ttl||0), ns=ttl?!!c.secure:!!v;
    const {error}=await client.rpc('set_chat_timer',{conv:String(c.id),ttl:nt,sec:ns}); if(error) return toast(sqlErr(error));
    c.ttl=nt; c.secure=ns; d.remove(); secRoom=ns; applySecure(); updateFlagChip(); renderCard(); toast(ttl?(nt?'Исчезающие сообщения: '+ttlLabel(nt):'Исчезающие сообщения выключены'):(ns?'Защита включена':'Защита выключена')); };
  document.body.appendChild(d);
}
function sweepExpired(){ const now=Date.now(); let any=false;
  document.querySelectorAll('#msgs .m[data-exp]').forEach(d=>{ const t=Date.parse(d.dataset.exp); if(!t) return; const left=t-now, tm=d.querySelector('.tmr'); if(tm) tm.textContent=left>0&&left<90000?Math.ceil(left/1000)+' с':'';
    if(left<=0&&!d.classList.contains('vanish')){ d.classList.add('vanish'); any=true; setTimeout(()=>{ msgMap.delete(d.dataset.id); d.remove(); },750); } });
  if(any) purgeExpired(); }
setInterval(()=>{ if(!document.hidden) sweepExpired(); },1000);
async function purgeExpired(){ if(!me||Date.now()-purgeT<8000) return; purgeT=Date.now();
  try{ const {data,error}=await client.rpc('purge_expired'); if(error||!data?.length) return;
    const m=data.filter(x=>x.mtype!=='voice').map(x=>x.path), v=data.filter(x=>x.mtype==='voice').map(x=>x.path);
    if(m.length) await client.storage.from('media').remove(m); if(v.length) await client.storage.from('voice').remove(v);
  }catch(e){} }
$('rec-once').onclick=()=>setOnce(!onceOn,true);
$('msgs').addEventListener('click',e=>{ const b=e.target.closest('[data-once]'); if(b){ e.stopPropagation(); e.preventDefault(); openOnce(b.dataset.once); } },true);
async function openOnce(id){
  const m=msgMap.get(id); if(!m||onceBusy) return; onceBusy=true;
  try{
    const {data:path,error}=await client.rpc('open_once',{msg:String(id)}); if(error) throw error; if(!path) throw new Error('Файл недоступен');
    const bucket=m.message_type==='voice'?'voice':'media';
    const {data:sg,error:e2}=await client.storage.from(bucket).createSignedUrl(path,120); if(e2) throw e2;
    refreshMessage({id,once_opened_at:new Date().toISOString()});
    showOnce(m,sg.signedUrl,bucket,path);
  }catch(e){ const t=e.message||String(e); toast(/already/.test(t)?'Уже просмотрено':/function|does not exist|schema cache/i.test(t)?sqlErr(e):'Не удалось открыть: '+t); }
  onceBusy=false;
}
function showOnce(m,url,bucket,path){
  document.getElementById('once-v')?.remove(); secView=true; applySecure();
  const kind=m.message_type, round=kind==='video'&&Number(m.media_duration_ms)>0, d=document.createElement('div'); d.id='once-v'; d.className='once-v';
  const media=kind==='image'?`<img decoding="async" src="${esc(url)}" alt="" draggable="false">`:kind==='video'?`<video src="${esc(url)}" autoplay playsinline ${round?'':'controls'} controlsList="nodownload noplaybackrate" disablePictureInPicture class="${round?'rnd':''}"></video>`:`<div class="ov-voice"><div class="ov-ring"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></div><audio src="${esc(url)}" autoplay></audio><div class="ov-bar"><i></i></div></div>`;
  d.innerHTML=`<div class="ov-top"><span>${icn('eye')}${ONCE_LBL(m)} · одноразовое</span><button type="button" class="ov-x" aria-label="Закрыть">${icn('close')}</button></div><div class="ov-body">${media}</div><div class="ov-note">Файл будет удалён после закрытия</div>`;
  let closed=false; const close=()=>{ if(closed) return; closed=true; d.classList.add('out'); setTimeout(()=>d.remove(),260); secView=false; applySecure();
    client.storage.from(bucket).remove([path]).catch(()=>{}); };
  d.querySelector('.ov-x').onclick=close;
  const au=d.querySelector('audio'); if(au){ au.ontimeupdate=()=>{ const t=Number.isFinite(au.duration)?au.duration:Number(m.media_duration_ms)/1000||1; d.querySelector('.ov-bar i').style.width=Math.min(100,au.currentTime/t*100)+'%'; }; au.onended=()=>setTimeout(close,700); }
  const vd=d.querySelector('video'); if(vd) vd.onended=()=>setTimeout(close,500);
  document.body.appendChild(d);
}

/* ---- v0.45: вложения как в Telegram, редактор фото/видео, файлы ---- */
const SVGI=(p,c='')=>`<svg class="ic2 ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const P={gal:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/>',file:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',geo:'<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',art:'<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',con:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',crop:'<path d="M7 3v14h14M3 7h14v14"/>',pen:'<path d="M14.5 4.5l5 5L9 20H4v-5z"/>',adj:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',rot:'<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>',flip:'<path d="M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z"/>',send:'<path d="M21 3L3 11l7 2 2 7zM21 3L10 13"/>',undo:'<path d="M9 14L4 9l5-5M4 9h9a6 6 0 0 1 0 12h-3"/>',cut:'<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6"/>',ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',back:'<path d="M15 5l-7 7 7 7"/>',dl:'<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',txt:'<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',eraser:'<path d="M4 16l9-11 7 6-7 9H8zM9 20h11"/>',mark:'<path d="M5 19l3-1 9-9-3-3-9 9zM14 6l3 3M4 21h6"/>',vol:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',mute:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9l5 6M21 9l-5 6"/>',once:'<circle cx="12" cy="12" r="9" stroke-dasharray="3.2 3"/><path d="M10.2 9.6L12.6 8v8"/>',timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',play:'<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',pause:'<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>',poll:'<path d="M5 20V10M12 20V4M19 20v-7"/>'};
const fmtSize=b=>b<1024?b+' Б':b<1048576?Math.round(b/1024)+' КБ':(b/1048576).toFixed(1)+' МБ';
function fileHtml(m){ if(m.media_deleted_at) return `<div class="del">${icn('clock')}Файл удалён (срок хранения истёк)</div>`;
  const ext=((m.content||'').split('.').pop()||'').slice(0,4).toUpperCase();
  if(isSong(m.content)) return songHtml(m);
  return `<button type="button" class="fcard" data-file="${esc(m.id)}"><span class="fi">${SVGI(P.file)}<b>${esc(ext)}</b></span><span class="fm"><b>${esc(m.content||'Файл')}</b><small>${fmtSize(Number(m.media_duration_ms)||0)}</small></span><span class="fd">${SVGI(P.dl)}</span></button>`; }
$('msgs').addEventListener('click',async e=>{ const b=e.target.closest('[data-file]'); if(!b) return; e.stopPropagation(); e.preventDefault();
  const m=msgMap.get(b.dataset.file); if(!m) return; if(currentChat()?.secure) return toast('Скачивание отключено в защищённом чате');
  const {data,error}=await client.storage.from('media').createSignedUrl(m.media_path,300,{download:m.content||true}); if(error) return toast(error.message);
  const a=document.createElement('a'); a.href=data.signedUrl; a.download=m.content||''; document.body.appendChild(a); a.click(); a.remove(); },true);

/* --- 0.64.23: песни в чате --- */
function asAudio(f){ const t={mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',oga:'audio/ogg',opus:'audio/ogg',wav:'audio/wav',flac:'audio/flac'}[(f.name||'').split('.').pop().toLowerCase()];
  return t&&!(f.type||'').startsWith('audio/')?new File([f],f.name,{type:t}):f; }
const isSong=n=>/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(n||'');
var song=null; /* {id, conv, audio} */
function songHtml(m){ const on=song&&song.id===String(m.id), playing=on&&!song.audio.paused;
  return `<div class="fcard song"><button type="button" class="fi" data-song="${esc(m.id)}" aria-label="${playing?'Пауза':'Слушать'}">${playing?PAUSE_SVG:PLAY_SVG}</button><span class="fm"><b>${esc(m.content)}</b><small>${fmtSize(Number(m.media_duration_ms)||0)}</small><span class="sbar"><i></i></span></span><button type="button" class="fd" data-file="${esc(m.id)}" aria-label="Скачать">${SVGI(P.dl||'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}</button></div>`; }
function songPaint(){ if(!song) return; const b=document.querySelector(`#msgs [data-song="${CSS.escape(song.id)}"]`); if(!b) return;
  const playing=!song.audio.paused; b.innerHTML=playing?PAUSE_SVG:PLAY_SVG; b.setAttribute('aria-label',playing?'Пауза':'Слушать');
  const d=song.audio.duration, i=b.parentElement.querySelector('.sbar i'); if(i&&d>0&&Number.isFinite(d)) i.style.width=(song.audio.currentTime/d*100)+'%'; }
function stopSong(){ if(!song) return; const s=song; s.audio.pause(); s.audio.currentTime=0; songPaint(); song=null; s.audio.removeAttribute('src'); }
$('msgs').addEventListener('click',async e=>{ const b=e.target.closest('[data-song]'); if(!b) return; e.stopPropagation(); e.preventDefault();
  const id=b.dataset.song; if(song&&song.id===id){ song.audio.paused?song.audio.play().catch(()=>{}):song.audio.pause(); return; }
  const m=msgMap.get(id); if(!m) return; stopSong(); stopVoice();
  const a=new Audio(), s={id,conv:current?.id,audio:a}; song=s;
  a.onplay=a.onpause=a.onended=()=>{ if(song===s) songPaint(); };
  a.ontimeupdate=()=>{ if(song!==s) return; if(current?.id!==s.conv) return stopSong(); songPaint(); };
  try{ const {data,error}=await client.storage.from('media').createSignedUrl(m.media_path,3600); if(error) throw error; if(song!==s) return; a.src=data.signedUrl; await a.play(); }
  catch(err){ if(song!==s) return; stopSong(); toast('Не удалось воспроизвести: '+(err.message||err)); } },true);

/* --- отправка подготовленного файла --- */
async function sendPrepared({blob,type,ext,kind,caption,tm,size}){
  if(!blob||!current||!me) return; if(editing) return toast('Сначала закончите изменение сообщения');
  const convId=current.id, rid=replyTo?.id||null; toast('Отправляю…');
  try{
    const path=`${convId}/${me.id}/${Date.now()}.${ext}`;
    const up=await client.storage.from('media').upload(path,blob,{contentType:type}); if(up.error) throw up.error;
    const row={conversation_id:convId,sender_id:me.id,content:caption||'',message_type:kind,media_path:path}; if(kind==='file') row.media_duration_ms=size||blob.size;
    stampRow(row,convId); if(tm?.once&&kind!=='file') row.once=true; if(tm?.ttl>0) row.expires_at=new Date(Date.now()+tm.ttl*1000).toISOString(); if(rid) row.reply_to_id=rid;
    const {data,error}=await client.from('messages').insert(row).select().single();
    if(error){ client.storage.from('media').remove([path]).catch(()=>{}); throw error; }
    $('text').value=''; $('text').style.height='auto'; stopTyping(); syncBtns(); saveDraft(); replyTo=null; $('reply-bar').hidden=true;
    appendMessage(data); loadChats().catch(()=>{}); toast('Отправлено');
  }catch(e){ toast('Вложение не отправлено: '+(e.message||e)); }
}
async function sendDoc(f){ f=asAudio(f); if(f.size>50*1024*1024) return toast('Файл больше 50 МБ'); const ext=((f.name||'').split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'bin';
  await sendPrepared({blob:f,type:f.type||'application/octet-stream',ext,kind:'file',caption:f.name||'Файл',size:f.size}); }

/* --- шторка вложений --- */
const mkIn=(id,acc,extra)=>{ let i=document.getElementById(id); if(!i){ i=document.createElement('input'); i.type='file'; i.id=id; i.hidden=true; i.accept=acc; if(extra==='cam') i.setAttribute('capture','environment'); if(extra==='multi') i.multiple=true; document.body.appendChild(i); } return i; };
$('media-file').multiple=true;
const camIn=mkIn('cam-file','image/*,video/*','cam'), docIn=mkIn('doc-file','*/*','multi');
$('media-file').onchange=e=>{ const fs=[...e.target.files]; e.target.value=''; medOpen(fs); };
camIn.onchange=e=>{ const fs=[...e.target.files]; e.target.value=''; medOpen(fs); };
docIn.onchange=async e=>{ const fs=[...e.target.files]; e.target.value=''; for(const f of fs) await sendDoc(f); };
let attTab='gal';
function closeAtt(){ const d=document.getElementById('att'); if(!d) return; d.classList.add('out'); setTimeout(()=>d.remove(),240); }
function attPaint(){ const d=document.getElementById('att'); if(!d) return;
  d.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===attTab));
  const T={gal:`<button type="button" class="att-tile big" data-a="photo">${SVGI(P.gal)}<b>Фото и видео</b><small>Из галереи, можно несколько</small></button><button type="button" class="att-tile big" data-a="cam">${SVGI(P.cam)}<b>Камера</b><small>Снять фото или видео</small></button>`,
    file:`<button type="button" class="att-tile big" data-a="mus">${SVGI('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>')}<b>Музыка</b><small>Песни с телефона, до 50 МБ</small></button><button type="button" class="att-tile big" data-a="doc">${SVGI(P.file)}<b>Выбрать файл</b><small>Любой документ до 50 МБ</small></button>`};
  const S={geo:['Геопозиция','Отправка места на карте'],art:['Статья','Красивое оформление длинного текста'],con:['Контакт','Отправка контакта из телефонной книги']};
  $('att-panel').innerHTML=T[attTab]||`<div class="att-stub">${SVGI(P[attTab],'big')}<b>${S[attTab][0]}</b><small>${S[attTab][1]}</small><span>Скоро</span></div>`; }
function openAttach(){ if(!current) return; document.getElementById('att')?.remove();
  const d=document.createElement('div'); d.id='att'; d.className='att-ov';
  d.innerHTML=`<div class="att-body"><i class="att-h"></i><div class="att-panel" id="att-panel"></div><nav class="att-tabs">${[['gal','Галерея'],['file','Файл'],['geo','Геопозиция'],['art','Статья'],['con','Контакт']].map(t=>`<button type="button" data-t="${t[0]}">${SVGI(P[t[0]])}<span>${t[1]}</span></button>`).join('')}</nav></div>`;
  d.onclick=e=>{ if(e.target===d) return closeAtt(); const t=e.target.closest('[data-t]'); if(t){ attTab=t.dataset.t; return attPaint(); }
    const a=e.target.closest('[data-a]'); if(!a) return; if(a.dataset.a==='photo'){ closeAtt(); $('media-file').click(); } else if(a.dataset.a==='cam'){ closeAtt(); camIn.click(); } else if(a.dataset.a==='doc'){ closeAtt(); docIn.click(); } else if(a.dataset.a==='mus'){ closeAtt(); mkIn('aud-file','audio/*','multi').onchange=async ev=>{ const fs=[...ev.target.files]; ev.target.value=''; for(const f of fs) await sendDoc(f); }; $('aud-file').click(); } };
  document.body.appendChild(d); attPaint(); }
$('attach').onclick=openAttach;

/* --- редактор: оболочка --- */
let medQ=[], medTotal=0;
function medOpen(files){ medQ=files.filter(f=>/^(image|video)\//.test(f.type)); medTotal=medQ.length; if(!medQ.length) return toast('Можно отправлять только фото и видео'); medNext(); }
function medNext(){ const f=medQ.shift(); if(!f) return; if(f.type.startsWith('image/')) edImage(f); else edVideo(f); }
const TM_OPTS=[[0,0,'Без таймера'],[1,0,'Одноразовое'],[0,10,'Исчезнет через 10 секунд'],[0,60,'Через 1 минуту'],[0,3600,'Через 1 час'],[0,86400,'Через 1 день']];
function medShell(f,kind){
  document.getElementById('med')?.remove();
  const d=document.createElement('div'); d.id='med'; d.className='med';
  const idx=medTotal-medQ.length;
  d.innerHTML=`<div class="med-top"><button type="button" class="med-ib" data-m="back" aria-label="Назад">${SVGI(P.back)}</button><b class="med-title">${esc(current?.title||'')}</b><span class="med-cnt">${medTotal>1?idx+'/'+medTotal:''}</span><span class="med-tl"></span></div><div class="med-stage" id="med-stage"></div><div class="med-sub" id="med-sub" hidden></div><div class="med-cap"><textarea id="med-cap" rows="1" maxlength="1000" placeholder="Добавить подпись…"></textarea><button type="button" class="med-tm" id="med-tm" aria-label="Таймер">${SVGI(P.once)}</button></div><div class="med-bar" id="med-bar"></div><div class="med-menu" id="med-menu" hidden></div>`;
  document.body.appendChild(d); $('med-cap').value=$('text').value;
  const st={tm:{once:false,ttl:0}};
  const paintTm=()=>{ const b=$('med-tm'); b.classList.toggle('on',st.tm.once||st.tm.ttl>0); b.innerHTML=st.tm.ttl>0?SVGI(P.timer):SVGI(P.once); };
  $('med-tm').onclick=()=>{ const m=$('med-menu'); if(!m.hidden){ m.hidden=true; return; }
    m.innerHTML=TM_OPTS.filter(o=>!(o[0]&&kind!=='image'&&kind!=='video')).map(o=>`<button type="button" data-o="${o[0]}:${o[1]}" class="${(st.tm.once?1:0)===o[0]&&st.tm.ttl===o[1]?'cur':''}">${o[2]}</button>`).join(''); m.hidden=false; };
  $('med-menu').onclick=e=>{ const b=e.target.closest('[data-o]'); if(!b) return; const [o,t]=b.dataset.o.split(':').map(Number); st.tm={once:!!o,ttl:t}; $('med-menu').hidden=true; paintTm(); };
  st.close=()=>{ d.classList.add('out'); setTimeout(()=>d.remove(),240); };
  st.root=d; return st;
}

/* --- редактор фото --- */
function drawStroke(c,s){ c.save();
  if(s.t){ c.font=`700 ${s.sz}px sans-serif`; c.fillStyle=s.color; c.textAlign='center'; c.textBaseline='middle'; c.shadowColor='#0009'; c.shadowBlur=s.sz/6; c.fillText(s.t,s.x,s.y); c.restore(); return; }
  c.lineCap='round'; c.lineJoin='round'; c.lineWidth=s.w; c.strokeStyle=s.color; if(s.m==='mark'){ c.globalAlpha=.4; c.lineCap='butt'; } if(s.m==='erase') c.globalCompositeOperation='destination-out';
  c.beginPath(); s.p.forEach((q,i)=>i?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1])); if(s.p.length===1) c.lineTo(s.p[0][0]+.1,s.p[0][1]); c.stroke(); c.restore(); }
const COLORS=['#ff453a','#ff9f0a','#ffd60a','#32d74b','#0a84ff','#bf5af2','#ffffff','#000000'];
async function edImage(f,opt){
  const bmp=await createImageBitmap(f).catch(()=>null); if(!bmp) return toast('Не удалось открыть фото');
  const k=Math.min(1,2048/Math.max(bmp.width,bmp.height));
  if(opt){ medQ=[]; medTotal=1; }
  const E=medShell(f,'image'); E.bc=document.createElement('canvas'); E.bc.width=Math.round(bmp.width*k); E.bc.height=Math.round(bmp.height*k); E.bc.getContext('2d').drawImage(bmp,0,0,E.bc.width,E.bc.height);
  Object.assign(E,{strokes:[],adj:{b:0,c:0,s:0},hd:false,tool:'',color:COLORS[0],size:6,mode:'pen',sub:'draw',mark:0});
  const stage=$('med-stage'); stage.innerHTML='<div class="med-wrap" id="mw"><canvas id="mbc"></canvas><canvas id="mdc"></canvas><div class="crop" id="crop" hidden><i data-c="tl"></i><i data-c="tr"></i><i data-c="bl"></i><i data-c="br"></i></div></div>';
  const mw=$('mw'), mbc=$('mbc'), mdc=$('mdc'); E.dc=mdc; let fcv=null; E.fr={z:1,x:0,y:0}; E.blur=false;
  if(opt){ E.root.querySelector('.med-cap')?.remove(); E.root.querySelector('.med-title').textContent=opt.mode==='wall'?'Предпросмотр обоев':'Фото профиля'; }
  const fit=()=>{ const r=stage.getBoundingClientRect(), s=Math.min(r.width/E.bc.width,r.height/E.bc.height); mw.style.width=Math.floor(E.bc.width*s)+'px'; mw.style.height=Math.floor(E.bc.height*s)+'px'; };
  const filt=()=>{ mbc.style.filter=`brightness(${1+E.adj.b/100}) contrast(${1+E.adj.c/100}) saturate(${1+E.adj.s/100})`; if(fcv) fcv.style.filter=mbc.style.filter+(E.blur?' blur(9px)':''); };
  const render=()=>{ mbc.width=mdc.width=E.bc.width; mbc.height=mdc.height=E.bc.height; mbc.getContext('2d').drawImage(E.bc,0,0); const c=mdc.getContext('2d'); c.clearRect(0,0,mdc.width,mdc.height); E.strokes.forEach(s=>drawStroke(c,s)); fit(); filt(); };
  const redraw=()=>{ const c=mdc.getContext('2d'); c.clearRect(0,0,mdc.width,mdc.height); E.strokes.forEach(s=>drawStroke(c,s)); };
  const bake=()=>{ if(!E.strokes.length) return; const c=E.bc.getContext('2d'); c.drawImage(mdc,0,0); E.strokes=[]; };
  const bar=$('med-bar'), sub=$('med-sub'), tl=E.root.querySelector('.med-tl');
  const main=()=>{ E.tool=''; sub.hidden=true; tl.innerHTML=''; $('crop').hidden=true; if(opt){ bar.innerHTML=optBar(); showFrame(true); return; } bar.innerHTML=`<div class="med-tools"><button type="button" data-t="crop">${SVGI(P.crop)}</button><button type="button" data-t="draw">${SVGI(P.pen)}</button><button type="button" data-t="q" class="q">${E.hd?'HD':'SD'}</button><button type="button" data-t="adj">${SVGI(P.adj)}</button></div><button type="button" class="med-send" data-t="send" aria-label="Отправить">${SVGI(P.send)}</button>`; };
  const subBar=(html,apply,cancel)=>{ sub.hidden=false; sub.innerHTML=html; bar.innerHTML=`<button type="button" class="med-tx" data-t="cancel">${SVGI(P.x)}</button><span class="med-hint"></span><button type="button" class="med-tx ok" data-t="apply">${SVGI(P.ok)}</button>`; E.apply=apply; E.cancel=cancel; };
  const setCrop=()=>{ const r=E.crop, el=$('crop'); el.style.left=r.x*100+'%'; el.style.top=r.y*100+'%'; el.style.width=r.w*100+'%'; el.style.height=r.h*100+'%'; };
  const doCrop=()=>{ bake(); const r=E.crop, nw=Math.max(8,Math.round(r.w*E.bc.width)), nh=Math.max(8,Math.round(r.h*E.bc.height)), n=document.createElement('canvas'); n.width=nw; n.height=nh; n.getContext('2d').drawImage(E.bc,Math.round(r.x*E.bc.width),Math.round(r.y*E.bc.height),nw,nh,0,0,nw,nh); E.bc=n; render(); };
  const xform=fn=>{ bake(); const o=E.bc, n=document.createElement('canvas'); fn(o,n); E.bc=n; E.crop={x:0,y:0,w:1,h:1}; render(); setCrop(); E.fdraw?.(); };
  const toolCrop=()=>{ E.tool='crop'; bake(); E.crop={x:0,y:0,w:1,h:1}; $('crop').hidden=false; setCrop(); subBar(`<div class="med-row"><button type="button" data-s="flip">${SVGI(P.flip)}</button><button type="button" data-s="rot">${SVGI(P.rot)}</button><button type="button" data-s="reset" class="txt">Сбросить</button></div>`,()=>{ doCrop(); main(); },()=>{ main(); }); };
  const toolDraw=()=>{ E.tool='draw'; E.mark=E.strokes.length; tl.innerHTML=`<button type="button" class="med-ib" data-t="undo">${SVGI(P.undo)}</button><button type="button" class="med-ib txt" data-t="clear">Очистить</button>`;
    const paint=()=>{ sub.innerHTML=`<div class="med-seg"><button type="button" data-s="tab:draw" class="${E.sub==='draw'?'on':''}">РИСУНОК</button><button type="button" data-s="tab:text" class="${E.sub==='text'?'on':''}">ТЕКСТ</button></div><div class="med-row">${COLORS.map(c=>`<button type="button" class="swc ${c===E.color?'on':''}" data-s="col:${c}" style="--c:${c}"></button>`).join('')}</div>${E.sub==='draw'?`<div class="med-row">${[['pen','pen'],['mark','mark'],['erase','eraser']].map(t=>`<button type="button" class="${E.mode===t[0]?'on':''}" data-s="mode:${t[0]}">${SVGI(P[t[1]])}</button>`).join('')}<input type="range" min="2" max="28" value="${E.size}" id="med-sz"></div>`:'<div class="med-hint2">Нажми на фото, чтобы добавить текст</div>'}`; $('med-sz')?.addEventListener('input',e=>{ E.size=+e.target.value; }); };
    subBar('',()=>{ bake(); main(); },()=>{ E.strokes.length=E.mark; redraw(); main(); }); E.paintDraw=paint; paint(); };
  const toolAdj=()=>{ E.tool='adj'; const sv={...E.adj}; const rows=[['b','Яркость'],['c','Контраст'],['s','Насыщенность']];
    subBar(`<div class="med-adj">${rows.map(r=>`<label><span>${r[1]}</span><input type="range" min="-50" max="50" value="${E.adj[r[0]]}" data-adj="${r[0]}"></label>`).join('')}</div>`,()=>main(),()=>{ E.adj=sv; filt(); main(); }); };

  /* --- v0.46: рамка (аватар / обои): двигать, щипком увеличивать --- */
  function optBar(){ const w=opt.mode==='wall'; return `<div class="med-tools sm"><button type="button" data-t="crop">${SVGI(P.crop)}</button><button type="button" data-s="rot">${SVGI(P.rot)}</button><button type="button" data-t="draw">${SVGI(P.pen)}</button><button type="button" data-t="adj">${SVGI(P.adj)}</button></div>`+(w?`<button type="button" class="med-set" data-t="send">Установить</button>`:`<button type="button" class="med-send" data-t="send" aria-label="Готово">${SVGI(P.ok)}</button>`); }
  const clampFr=()=>{ const H=E.fh, bw=E.bc.width, bh=E.bc.height, fr=E.fr; fr.z=Math.max(1,Math.min(8,fr.z)); const s=Math.max(H.w/bw,H.h/bh)*fr.z, mx=Math.max(0,(bw*s-H.w)/2), my=Math.max(0,(bh*s-H.h)/2); fr.x=Math.max(-mx,Math.min(mx,fr.x)); fr.y=Math.max(-my,Math.min(my,fr.y)); return s; };
  function frLayout(){ const r=stage.getBoundingClientRect(), sw=r.width, sh=r.height; let w,h;
    if(opt.mode==='wall'){ const A=innerWidth/innerHeight; h=sh*.96; w=h*A; if(w>sw*.96){ w=sw*.96; h=w/A; } } else { w=h=Math.min(sw,sh)*.86; }
    E.fs={w:sw,h:sh}; E.fh={x:(sw-w)/2,y:(sh-h)/2,w,h}; const d=Math.min(2,devicePixelRatio||1); fcv.width=Math.round(sw*d); fcv.height=Math.round(sh*d);
    const ho=$('fh'); ho.style.cssText=`left:${E.fh.x}px;top:${E.fh.y}px;width:${w}px;height:${h}px`; }
  function frDraw(){ if(!fcv) return; const s=clampFr(), H=E.fh, c=fcv.getContext('2d'), d=fcv.width/E.fs.w, bw=E.bc.width, bh=E.bc.height;
    c.setTransform(d,0,0,d,0,0); c.clearRect(0,0,E.fs.w,E.fs.h); c.drawImage(E.bc,H.x+H.w/2+E.fr.x-bw*s/2,H.y+H.h/2+E.fr.y-bh*s/2,bw*s,bh*s); }
  function frZoomAt(px,py,k){ const r=stage.getBoundingClientRect(), H=E.fh, qx=px-r.left-(H.x+H.w/2), qy=py-r.top-(H.y+H.h/2), nz=Math.max(1,Math.min(8,E.fr.z*k)), k2=nz/E.fr.z; E.fr.x=qx+(E.fr.x-qx)*k2; E.fr.y=qy+(E.fr.y-qy)*k2; E.fr.z=nz; }
  function showFrame(on){ let F=$('frm'); mw.style.display=on?'none':''; if(!on){ if(F) F.hidden=true; return; } bake();
    if(!F){ F=document.createElement('div'); F.id='frm'; F.className='frm'; const w=opt.mode==='wall';
      F.innerHTML=`<canvas id="fcv"></canvas><div class="frm-hole ${w?'wall':'circ'}" id="fh">${w?'<div class="fr-b l">Иногда обои выглядят лучше с эффектом размытия.</div><div class="fr-b r">Отличная идея.</div><button type="button" class="fr-pill" data-t="blur"><i></i>Размытие</button>':''}</div>`;
      stage.appendChild(F); fcv=$('fcv'); filt();
      const pts=new Map(); let pd=0, pc=null;
      F.addEventListener('pointerdown',e=>{ if(e.target.closest('.fr-pill')) return; F.setPointerCapture(e.pointerId); pts.set(e.pointerId,[e.clientX,e.clientY]); pd=0; pc=null; e.preventDefault(); });
      F.addEventListener('pointermove',e=>{ const p=pts.get(e.pointerId); if(!p) return; pts.set(e.pointerId,[e.clientX,e.clientY]);
        if(pts.size===1){ E.fr.x+=e.clientX-p[0]; E.fr.y+=e.clientY-p[1]; }
        else if(pts.size===2){ const [a,b]=[...pts.values()], d=Math.hypot(a[0]-b[0],a[1]-b[1]), cx=(a[0]+b[0])/2, cy=(a[1]+b[1])/2; if(pd) frZoomAt(cx,cy,d/pd); if(pc){ E.fr.x+=cx-pc[0]; E.fr.y+=cy-pc[1]; } pd=d; pc=[cx,cy]; }
        frDraw(); });
      ['pointerup','pointercancel'].forEach(t=>F.addEventListener(t,e=>{ pts.delete(e.pointerId); pd=0; pc=null; }));
      F.addEventListener('wheel',e=>{ e.preventDefault(); frZoomAt(e.clientX,e.clientY,e.deltaY<0?1.12:1/1.12); frDraw(); },{passive:false});
      E.fdraw=()=>{ const f=$('frm'); if(f&&!f.hidden){ frLayout(); frDraw(); } }; }
    F.hidden=false; frLayout(); frDraw(); }
  async function frExport(){ bake(); const H=E.fh, wall=opt.mode==='wall', ow=wall?900:512, oh=Math.round(ow*H.h/H.w), r=ow/H.w, s=clampFr(), bw=E.bc.width, bh=E.bc.height;
    const o=document.createElement('canvas'); o.width=ow; o.height=oh; const c=o.getContext('2d'); c.fillStyle='#000'; c.fillRect(0,0,ow,oh);
    try{ c.filter=`brightness(${1+E.adj.b/100}) contrast(${1+E.adj.c/100}) saturate(${1+E.adj.s/100})`; }catch(e){}
    c.drawImage(E.bc,(H.w/2+E.fr.x-bw*s/2)*r,(H.h/2+E.fr.y-bh*s/2)*r,bw*s*r,bh*s*r); try{ c.filter='none'; }catch(e){}
    if(wall&&E.blur){ const t=document.createElement('canvas'); t.width=Math.max(8,ow>>4); t.height=Math.max(8,oh>>4); const tc=t.getContext('2d'); tc.imageSmoothingQuality='high'; tc.drawImage(o,0,0,t.width,t.height); c.imageSmoothingQuality='high'; c.drawImage(t,0,0,ow,oh); }
    return new Promise(res=>o.toBlob(res,'image/jpeg',.85)); }
  E.opt=opt||null;
  main();
  const askText=(x,y)=>{ const w=document.createElement('div'); w.className='med-txt'; w.innerHTML='<input maxlength="60" placeholder="Текст"><button type="button">OK</button>'; E.root.appendChild(w); const i=w.querySelector('input'); i.focus();
    const done=()=>{ const t=i.value.trim(); w.remove(); if(t){ E.strokes.push({t,x,y,color:E.color,sz:Math.round(E.size*3.4*(E.bc.width/mw.getBoundingClientRect().width))+14}); redraw(); } }; w.querySelector('button').onclick=done; i.onkeydown=e=>{ if(e.key==='Enter') done(); }; };
  let cur=null; const pos=e=>{ const r=mdc.getBoundingClientRect(); return [(e.clientX-r.left)*mdc.width/r.width,(e.clientY-r.top)*mdc.width/r.width]; };
  mdc.addEventListener('pointerdown',e=>{ if(E.tool!=='draw') return; e.preventDefault(); const p=pos(e);
    if(E.sub==='text'){ askText(p[0],p[1]); return; }
    cur={p:[p],color:E.color,m:E.mode,w:E.size*(mdc.width/mdc.getBoundingClientRect().width)*(E.mode==='mark'?2.2:1)}; E.strokes.push(cur); mdc.setPointerCapture(e.pointerId); redraw(); });
  mdc.addEventListener('pointermove',e=>{ if(!cur) return; cur.p.push(pos(e)); redraw(); });
  ['pointerup','pointercancel'].forEach(t=>mdc.addEventListener(t,()=>{ cur=null; }));
  // crop drag
  let cd=null; $('crop').addEventListener('pointerdown',e=>{ const c=e.target.dataset.c||'mv', r=mw.getBoundingClientRect(); cd={c,x:e.clientX,y:e.clientY,r0:{...E.crop},w:r.width,h:r.height}; $('crop').setPointerCapture(e.pointerId); e.preventDefault(); });
  $('crop').addEventListener('pointermove',e=>{ if(!cd) return; const dx=(e.clientX-cd.x)/cd.w, dy=(e.clientY-cd.y)/cd.h, o=cd.r0, m=.1; let {x,y,w,h}=o;
    if(cd.c==='mv'){ x=Math.max(0,Math.min(1-w,o.x+dx)); y=Math.max(0,Math.min(1-h,o.y+dy)); }
    else{ if(cd.c.includes('l')){ const nx=Math.max(0,Math.min(o.x+o.w-m,o.x+dx)); w=o.x+o.w-nx; x=nx; } if(cd.c.includes('r')) w=Math.max(m,Math.min(1-o.x,o.w+dx)); if(cd.c[0]==='t'){ const ny=Math.max(0,Math.min(o.y+o.h-m,o.y+dy)); h=o.y+o.h-ny; y=ny; } if(cd.c[0]==='b') h=Math.max(m,Math.min(1-o.y,o.h+dy)); }
    E.crop={x,y,w,h}; setCrop(); });
  ['pointerup','pointercancel'].forEach(t=>$('crop').addEventListener(t,()=>{ cd=null; }));
  E.root.addEventListener('input',e=>{ const a=e.target.dataset?.adj; if(a){ E.adj[a]=+e.target.value; filt(); } });
  E.root.addEventListener('click',async e=>{ const m=e.target.closest('[data-m]'); if(m){ if(E.tool&&E.cancel) E.cancel(); E.close(); medQ=[]; return; }
    const t=e.target.closest('[data-t]')?.dataset.t, s=e.target.closest('[data-s]')?.dataset.s;
    if(opt){ if(t==='blur'){ E.blur=!E.blur; e.target.closest('.fr-pill')?.classList.toggle('on',E.blur); filt(); return; }
      if(t==='send'){ const b=await frExport(); E.close(); if(b) opt.onDone(b); else toast('Не удалось подготовить фото'); return; }
      if(t==='crop'||t==='draw'||t==='adj') showFrame(false); }
    if(t==='crop') toolCrop(); else if(t==='draw'){ toolDraw(); } else if(t==='adj') toolAdj();
    else if(t==='q'){ E.hd=!E.hd; main(); toast(E.hd?'Высокое качество (HD)':'Обычное качество (SD)'); }
    else if(t==='cancel') E.cancel?.(); else if(t==='apply') E.apply?.();
    else if(t==='undo'){ E.strokes.pop(); redraw(); } else if(t==='clear'){ E.strokes.length=0; redraw(); }
    else if(t==='send'){ E.close(); const cap=$('med-cap')?.value||''; const blob=await edExport(E); await sendPrepared({blob,type:'image/jpeg',ext:'jpg',kind:'image',caption:cap,tm:E.tm}); medNext(); }
    if(s){ const [k,v]=s.split(':');
      if(k==='flip') xform((o,n)=>{ n.width=o.width; n.height=o.height; const c=n.getContext('2d'); c.translate(o.width,0); c.scale(-1,1); c.drawImage(o,0,0); });
      else if(k==='rot') xform((o,n)=>{ n.width=o.height; n.height=o.width; const c=n.getContext('2d'); c.translate(o.height,0); c.rotate(Math.PI/2); c.drawImage(o,0,0); });
      else if(k==='reset'){ E.crop={x:0,y:0,w:1,h:1}; setCrop(); }
      else if(k==='tab'){ E.sub=v; E.paintDraw(); } else if(k==='col'){ E.color=v; E.paintDraw(); } else if(k==='mode'){ E.mode=v; E.paintDraw(); } } });
  window.addEventListener('resize',fit); render();
}
async function edExport(E){ const max=E.hd?2048:1280, k=Math.min(1,max/Math.max(E.bc.width,E.bc.height)), o=document.createElement('canvas'); o.width=Math.round(E.bc.width*k); o.height=Math.round(E.bc.height*k);
  const c=o.getContext('2d'); try{ c.filter=`brightness(${1+E.adj.b/100}) contrast(${1+E.adj.c/100}) saturate(${1+E.adj.s/100})`; }catch(e){} c.drawImage(E.bc,0,0,o.width,o.height); c.filter='none'; c.drawImage(E.dc,0,0,o.width,o.height);
  return new Promise(r=>o.toBlob(r,'image/jpeg',E.hd?.92:.8)); }

/* --- редактор видео: обрезка по времени --- */
async function trimVideo(file,start,end,mute,onProg){
  const v=document.createElement('video'); v.src=URL.createObjectURL(file); v.playsInline=true; v.preload='auto';
  await new Promise((res,rej)=>{ v.onloadedmetadata=res; v.onerror=()=>rej(new Error('video')); });
  if(!v.captureStream) throw new Error('nocapture');
  v.currentTime=start; await new Promise(r=>{ v.onseeked=r; });
  const AC=window.AudioContext||window.webkitAudioContext, ac=new AC(); await ac.resume().catch(()=>{});
  const dest=ac.createMediaStreamDestination(); if(!mute) ac.createMediaElementSource(v).connect(dest);
  const vs=v.captureStream(), tracks=[...vs.getVideoTracks(),...(mute?[]:dest.stream.getAudioTracks())];
  const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';
  const rec=new MediaRecorder(new MediaStream(tracks),mime?{mimeType:mime,videoBitsPerSecond:2500000,audioBitsPerSecond:96000}:{}); const ch=[]; rec.ondataavailable=e=>{ if(e.data.size) ch.push(e.data); };
  const done=new Promise(r=>{ rec.onstop=r; }); rec.start(250); await v.play();
  await new Promise(res=>{ const iv=setInterval(()=>{ onProg?.(Math.min(1,(v.currentTime-start)/(end-start))); if(v.currentTime>=end||v.ended){ clearInterval(iv); res(); } },100); });
  v.pause(); rec.stop(); await done; ac.close().catch(()=>{}); URL.revokeObjectURL(v.src);
  return new Blob(ch,{type:'video/webm'}); }
function edVideo(f){
  if(f.size>50*1024*1024){ toast('Видео больше 50 МБ. Выберите покороче.'); return medNext(); }
  const V=medShell(f,'video'), url=URL.createObjectURL(f), stage=$('med-stage');
  Object.assign(V,{start:0,end:0,dur:0,mute:false});
  stage.innerHTML=`<video id="mv" src="${url}" playsinline preload="auto"></video><button type="button" class="med-play" id="mpl">${SVGI(P.play)}</button>`;
  $('med-bar').innerHTML=`<div class="med-tools"><button type="button" data-t="mute" id="mmute">${SVGI(P.vol)}</button><span class="med-trimlbl" id="mlbl"></span></div><button type="button" class="med-send" data-t="send" aria-label="Отправить">${SVGI(P.send)}</button>`;
  const sub=$('med-sub'); sub.hidden=false; sub.innerHTML=`<div class="trim" id="trim"><div class="tstrip" id="tstrip"></div><div class="tshade l" id="tsl"></div><div class="tshade r" id="tsr"></div><div class="th l" id="thl"></div><div class="th r" id="thr"></div><div class="tph" id="tph"></div></div>`;
  const v=$('mv'), trim=$('trim'), pl=$('mpl');
  const lbl=()=>{ $('mlbl').textContent=`${fmtDur(V.start*1000)} — ${fmtDur(V.end*1000)} · ${fmtDur((V.end-V.start)*1000)}`; };
  const lay=()=>{ const a=V.start/V.dur*100, b=V.end/V.dur*100; $('thl').style.left=a+'%'; $('thr').style.left=b+'%'; $('tsl').style.width=a+'%'; $('tsr').style.width=(100-b)+'%'; lbl(); };
  v.onloadedmetadata=async()=>{ V.dur=v.duration||1; V.end=V.dur; lay(); const sv=document.createElement('video'); sv.src=url; sv.muted=true; await new Promise(r=>{ sv.onloadeddata=r; sv.onerror=r; }); const n=8, c=document.createElement('canvas'); 
    for(let i=0;i<n;i++){ try{ sv.currentTime=Math.min(V.dur-.05,V.dur*(i+.5)/n); await new Promise(r=>{ sv.onseeked=r; setTimeout(r,800); }); const cv=document.createElement('canvas'); cv.width=72; cv.height=96; const k=Math.max(72/sv.videoWidth,96/sv.videoHeight); cv.getContext('2d').drawImage(sv,(72-sv.videoWidth*k)/2,(96-sv.videoHeight*k)/2,sv.videoWidth*k,sv.videoHeight*k); $('tstrip').appendChild(cv); }catch(e){} } };
  let drag=null; const frac=e=>{ const r=trim.getBoundingClientRect(); return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)); };
  ['thl','thr'].forEach(id=>{ const el=$(id); el.addEventListener('pointerdown',e=>{ drag=id; el.setPointerCapture(e.pointerId); v.pause(); pl.hidden=false; e.preventDefault(); });
    el.addEventListener('pointermove',e=>{ if(drag!==id) return; const t=frac(e)*V.dur; if(id==='thl'){ V.start=Math.max(0,Math.min(V.end-1,t)); v.currentTime=V.start; } else { V.end=Math.min(V.dur,Math.max(V.start+1,t)); v.currentTime=Math.max(V.start,V.end-.05); } lay(); });
    ['pointerup','pointercancel'].forEach(t=>el.addEventListener(t,()=>{ drag=null; })); });
  const tick=()=>{ if(!v.paused&&v.currentTime>=V.end){ v.currentTime=V.start; } if(V.dur) $('tph').style.left=(v.currentTime/V.dur*100)+'%'; V.raf=requestAnimationFrame(tick); }; tick();
  const toggle=()=>{ if(v.paused){ if(v.currentTime<V.start||v.currentTime>=V.end) v.currentTime=V.start; v.muted=V.mute; v.play().catch(()=>{}); pl.hidden=true; } else{ v.pause(); pl.hidden=false; } };
  v.onclick=toggle; pl.onclick=toggle;
  const end=()=>{ cancelAnimationFrame(V.raf); URL.revokeObjectURL(url); };
  V.root.addEventListener('click',async e=>{ if(e.target.closest('[data-m]')){ end(); V.close(); medQ=[]; return; }
    const t=e.target.closest('[data-t]')?.dataset.t; if(t==='mute'){ V.mute=!V.mute; v.muted=V.mute; $('mmute').innerHTML=V.mute?SVGI(P.mute):SVGI(P.vol); return; }
    if(t!=='send') return; const cap=$('med-cap').value; v.pause(); end();
    const full=V.start<.15&&V.end>V.dur-.15&&!V.mute; let blob=f, type=f.type, ext=((f.name||'').split('.').pop()||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'mp4';
    if(!full){ const ov=document.createElement('div'); ov.className='med-busy'; ov.innerHTML='<div><b>Обработка видео</b><i><u id="mbp"></u></i><small>Не закрывай приложение</small></div>'; V.root.appendChild(ov);
      try{ blob=await trimVideo(f,V.start,V.end,V.mute,p=>{ const u=document.getElementById('mbp'); if(u) u.style.width=Math.round(p*100)+'%'; }); type='video/webm'; ext='webm'; }
      catch(err){ if(err.message==='nocapture') toast('Обрезка не поддерживается в этом браузере, отправляю целиком'); else{ toast('Не удалось обрезать видео'); V.close(); return medNext(); } } }
    V.close(); await sendPrepared({blob,type,ext,kind:'video',caption:cap,tm:V.tm}); medNext(); });
}

/* ======== 0.57.1: избранное, отложенные и напоминания, перевод, ГС ======== */
const hhmm=d=>d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const fmtWhen=d=>{ const t=new Date(); return (d.toDateString()===t.toDateString()?'сегодня':d.toLocaleDateString([],{day:'numeric',month:'short'}))+' в '+hhmm(d); };
/* --- ГС: продолжить с места остановки, следующее автоматически --- */
function vposGet(id){ try{ return Number((JSON.parse(localStorage.getItem('kotak_vpos')||'{}'))[id])||0; }catch(e){ return 0; } }
function vposSet(id,s){ if(!id) return; try{ const o=JSON.parse(localStorage.getItem('kotak_vpos')||'{}'); if(s>2) o[id]=Math.round(s*10)/10; else delete o[id]; const k=Object.keys(o); if(k.length>200) k.slice(0,k.length-200).forEach(x=>delete o[x]); localStorage.setItem('kotak_vpos',JSON.stringify(o)); }catch(e){} }
function nextVoiceBtn(btn){ const all=[...document.querySelectorAll('#msgs .vplay')], i=all.indexOf(btn); if(i<0) return null; for(let k=i+1;k<all.length;k++){ if(all[k].parentElement.querySelector('.vun')) return all[k]; } return null; }
/* --- Избранное --- */
let favRows=[];
async function openFav(){ openPage($('favpage')); $('fav-body').innerHTML='<p class="muted tiny">Загрузка…</p>'; await loadFav(); }
async function loadFav(){
  const {data,error}=await client.from('saved_notes').select('*').order('created_at',{ascending:false}).limit(300);
  if(error){ $('fav-body').innerHTML='<p class="muted tiny">'+esc(sqlErr(error))+'</p>'; return; } favRows=data||[]; renderFav();
}
function renderFav(){
  const b=$('fav-body'); if(!favRows.length){ b.innerHTML='<p class="muted" style="text-align:center;margin-top:40px">Пока пусто.<br>Сохраняй сюда заметки, ссылки и сообщения из чатов.</p>'; return; }
  b.innerHTML=favRows.map(r=>`<div class="fav-it" data-id="${r.id}"><div class="fav-tx">${esc(r.content).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener">$1</a>')}</div><div class="fav-ft"><span>${esc(fmtWhen(new Date(r.created_at)))}</span><button type="button" data-a="copy">Копировать</button><button type="button" data-a="del">Удалить</button></div></div>`).join('');
}
async function addFav(text){ text=(text||'').trim(); if(!text) return false; const {data,error}=await client.from('saved_notes').insert({content:text.slice(0,4000)}).select().single(); if(error){ toast(sqlErr(error)); return false; } favRows.unshift(data); if(!$('favpage').hidden) renderFav(); return true; }
$('m-fav').onclick=()=>{ $('menu').hidden=true; openFav(); };
$('fav-back').onclick=()=>closePage();
$('fav-form').onsubmit=async e=>{ e.preventDefault(); const t=$('fav-text'); if(await addFav(t.value)){ t.value=''; t.style.height='auto'; } };
$('fav-text').addEventListener('input',()=>{ const t=$('fav-text'); t.style.height='auto'; t.style.height=Math.min(t.scrollHeight,120)+'px'; });
$('fav-body').onclick=async e=>{ const b=e.target.closest('[data-a]'); if(!b) return; const it=b.closest('.fav-it'), r=favRows.find(x=>String(x.id)===it.dataset.id); if(!r) return;
  if(b.dataset.a==='copy'){ try{ await navigator.clipboard.writeText(r.content); toast('Скопировано'); }catch(_){ toast('Не удалось скопировать'); } }
  else{ const {error}=await client.from('saved_notes').delete().eq('id',r.id); if(error) return toast(sqlErr(error)); favRows=favRows.filter(x=>x!==r); renderFav(); } };
$('act-fav').onclick=async()=>{ const m=target?.msg; $('sheet').hidden=true; if(!m||m.deleted_at) return; const t=m.content||previewOf(m); if(await addFav(t)) toast('Добавлено в избранное'); };
/* --- Перевод --- */
const trCache=new Map();
async function trText(s,to){ const parts=[]; let rest=s.slice(0,1800); while(rest.length){ let cut=Math.min(450,rest.length); if(rest.length>450){ const p=Math.max(rest.lastIndexOf('. ',450),rest.lastIndexOf('\n',450),rest.lastIndexOf(' ',450)); if(p>150) cut=p+1; } parts.push(rest.slice(0,cut)); rest=rest.slice(cut); }
  let out=''; for(const p of parts){ const r=await fetch('https://api.mymemory.translated.net/get?q='+encodeURIComponent(p)+'&langpair=Autodetect%7C'+to); const j=await r.json(); const t=j?.responseData?.translatedText; if(!t||j.responseStatus&&Number(j.responseStatus)!==200) throw new Error(j?.responseDetails||'нет ответа'); out+=t; } return out; }
$('act-tr').onclick=async()=>{ const m=target?.msg; $('sheet').hidden=true; if(!m?.content) return; const el=$('msgs').querySelector(`[data-id="${m.id}"]`); if(!el) return;
  const old=el.querySelector('.trn'); if(old){ old.remove(); return; }
  const to=window.LANG||'ru'; const box=document.createElement('div'); box.className='trn'; box.textContent='Перевожу…'; (el.querySelector('.t')||el).before(box);
  try{ let t=trCache.get(m.id+to); if(!t){ t=await trText(m.content,to); trCache.set(m.id+to,t); }
    if(t.trim().toLowerCase()===m.content.trim().toLowerCase()){ box.remove(); toast('Сообщение уже на этом языке'); return; } box.textContent=t; }
  catch(e){ box.remove(); toast('Перевод недоступен: '+(e.message||e)); } };
/* --- выбор времени --- */
function askWhen(title,onPick,extra){
  document.getElementById('when-sheet')?.remove(); const d=document.createElement('div'); d.className='sheet'; d.id='when-sheet';
  const now=new Date(), ev=new Date(now); ev.setHours(19,0,0,0); if(ev<=new Date(now.getTime()+20*60000)) ev.setDate(ev.getDate()+1);
  const mo=new Date(now); mo.setDate(mo.getDate()+1); mo.setHours(9,0,0,0);
  const opts=[['Через 1 час',new Date(now.getTime()+3600000)],['Вечером, '+hhmm(ev),ev],['Завтра утром, '+hhmm(mo),mo]];
  const loc=new Date(now.getTime()-now.getTimezoneOffset()*60000+3600000).toISOString().slice(0,16);
  d.innerHTML=`<div class="sheet-body"><h4>${esc(title)}</h4>${opts.map((o,i)=>`<button type="button" data-i="${i}">${esc(o[0])}</button>`).join('')}<div class="when-c"><input type="datetime-local" id="when-in" value="${loc}"><button type="button" id="when-ok">ОК</button></div>${extra||''}<button type="button" class="muted" id="when-x">Отмена</button></div>`;
  document.body.appendChild(d); const close=()=>d.remove();
  d.onclick=e=>{ if(e.target===d) return close(); if(e.target.id==='when-x') return close(); const b=e.target.closest('[data-i]'); if(b){ close(); onPick(opts[b.dataset.i][1]); return; }
    if(e.target.id==='when-ok'){ const v=$('when-in').value; if(!v) return; const t=new Date(v); if(!(t.getTime()>Date.now()+10000)) return toast('Выбери время в будущем'); close(); onPick(t); } };
  return d;
}
/* --- Отложенные сообщения: удержание кнопки отправки --- */
{ const sb=$('send-btn'); let tm=null, held=false;
  sb.addEventListener('pointerdown',()=>{ held=false; clearTimeout(tm); tm=setTimeout(()=>{ if($('text').value.trim()&&!editing&&current){ held=true; try{ navigator.vibrate?.(30); }catch(_){} openSchedule(); } },550); });
  ['pointerup','pointerleave','pointercancel'].forEach(ev=>sb.addEventListener(ev,()=>clearTimeout(tm)));
  sb.addEventListener('click',e=>{ if(held){ e.preventDefault(); e.stopImmediatePropagation(); held=false; } },true);
  sb.addEventListener('contextmenu',e=>e.preventDefault()); }
async function openSchedule(){
  const text=$('text').value.trim(), cid=String(current.id); if(!text) return;
  const sh=askWhen('Отправить позже',async t=>{ const {error}=await client.from('scheduled_messages').insert({conversation_id:cid,content:text,send_at:t.toISOString()}); if(error) return toast(sqlErr(error));
    $('text').value=''; $('text').style.height='auto'; syncBtns(); saveDraft(); toast('Отправлю '+fmtWhen(t)); },'<div id="sch-list"></div>');
  try{ const {data}=await client.from('scheduled_messages').select('*').eq('conversation_id',cid).eq('sent',false).order('send_at'); const L=sh.querySelector('#sch-list'); if(L&&data?.length){ L.innerHTML='<p class="sub">Запланировано в этом чате</p>'+data.map(r=>`<div class="sch-it"><span>${esc(fmtWhen(new Date(r.send_at)))} · ${esc(r.content.slice(0,40))}</span><button type="button" data-del="${r.id}">×</button></div>`).join('');
    L.onclick=async e=>{ const b=e.target.closest('[data-del]'); if(!b) return; const {error}=await client.from('scheduled_messages').delete().eq('id',b.dataset.del); if(!error) b.closest('.sch-it').remove(); }; } }catch(e){}
}
async function sendDueScheduled(){ if(!me||document.hidden) return; try{ const {data}=await client.rpc('send_due_scheduled'); if(data>0) loadChats().catch(()=>{}); }catch(e){} }
setInterval(sendDueScheduled,30000); document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ sendDueScheduled(); remTick(); if(current) loadPins(current); } });
/* --- Напоминания (пока только при открытом приложении) --- */
const remGet=()=>{ try{ return JSON.parse(localStorage.getItem('kotak_rem')||'[]'); }catch(e){ return []; } };
const remSet=a=>{ try{ localStorage.setItem('kotak_rem',JSON.stringify(a.slice(-50))); }catch(e){} };
$('act-remind').onclick=()=>{ const m=target?.msg, cid=current?.id; $('sheet').hidden=true; if(!m) return; const title=currentChat()?.title||'Чат';
  askWhen('Напомнить об этом сообщении',t=>{ const a=remGet(); a.push({id:Date.now()+''+Math.random().toString(36).slice(2,5),at:t.getTime(),cid,mid:m.id,title,text:(m.content||previewOf(m)||'').slice(0,160)}); remSet(a); toast('Напомню '+fmtWhen(t)); }); };
function remTick(){ const a=remGet(), now=Date.now(), due=a.filter(x=>x.at<=now); if(!due.length) return; remSet(a.filter(x=>x.at>now)); due.forEach((r,i)=>setTimeout(()=>remShow(r),i*400)); }
function remShow(r){ try{ navigator.vibrate?.([200,100,200]); }catch(_){} document.getElementById('rem-ban')?.remove(); const d=document.createElement('div'); d.id='rem-ban'; d.className='rem-ban';
  d.innerHTML=`<b>Напоминание · ${esc(r.title)}</b><span>${esc(r.text)}</span><div><button type="button" data-o="1">Открыть</button><button type="button" data-o="0">Закрыть</button></div>`; document.body.appendChild(d);
  d.onclick=e=>{ const b=e.target.closest('[data-o]'); if(!b) return; d.remove(); if(b.dataset.o==='1'){ const c=chats.find(x=>String(x.id)===String(r.cid)); if(c){ setTab('chats'); openChat(c).then?.(()=>setTimeout(()=>{ const t=$('msgs').querySelector(`[data-id="${r.mid}"]`); if(t){ t.scrollIntoView({block:'center',behavior:'smooth'}); t.classList.add('flash'); setTimeout(()=>t.classList.remove('flash'),1500); } },500)); } } };
  try{ if(window.Notification&&Notification.permission==='granted'&&document.hidden) new Notification('Напоминание · '+r.title,{body:r.text}); }catch(_){} }
setInterval(remTick,15000);

/* ======== 0.57.1 ======== */
let selMode=false, selIds=new Set(), fwdMulti=null, silentNext=false, hcUnlocked=false, badgeN=-1;
/* --- Выбор нескольких сообщений --- */
$('act-sel').onclick=()=>{ const id=target?.id; $('sheet').hidden=true; if(id) selStart(id); };
function selStart(id){ selMode=true; selIds=new Set(); $('room').classList.add('selmode'); let b=$('selbar');
  if(!b){ b=document.createElement('div'); b.id='selbar'; b.className='selbar'; b.innerHTML='<button type="button" data-s="x" aria-label="Отмена">✕</button><b id="sel-n">0</b><span></span><button type="button" data-s="copy">Копировать</button><button type="button" data-s="fwd">Переслать</button><button type="button" data-s="del" class="dng">Удалить</button>'; $('room').appendChild(b); b.onclick=selAct; }
  b.hidden=false; const m=$('msgs').querySelector(`[data-id="${id}"]`); if(m) selToggle(m,true); }
function selToggle(m,force){ const id=m.dataset.id; if(!id||String(id).startsWith('tmp-')) return; const on=force??!selIds.has(id); on?selIds.add(id):selIds.delete(id); m.classList.toggle('sel',on); $('sel-n').textContent=selIds.size; if(!selIds.size) selEnd(); }
function selEnd(){ selMode=false; selIds.clear(); $('room').classList.remove('selmode'); const b=$('selbar'); if(b) b.hidden=true; document.querySelectorAll('#msgs .m.sel').forEach(x=>x.classList.remove('sel')); }
function choose(title,opts){ document.getElementById('choose-sheet')?.remove(); const d=document.createElement('div'); d.className='sheet'; d.id='choose-sheet';
  d.innerHTML='<div class="sheet-body"><h4>'+esc(title)+'</h4>'+opts.map((o,i)=>`<button type="button" data-i="${i}"${o[2]?' style="color:#ff6b6b"':''}>${esc(o[0])}</button>`).join('')+'<button type="button" class="muted" data-i="x">Отмена</button></div>'; document.body.appendChild(d);
  d.onclick=e=>{ if(e.target===d){ d.remove(); return; } const b=e.target.closest('[data-i]'); if(!b) return; d.remove(); if(b.dataset.i!=='x') opts[b.dataset.i][1](); }; }
async function fwdMany(arr,cid){ let ok=0; for(const m of arr){ const orig=m.fwd_name||(m.sender_id===me.id?(me.display_name||me.username):nameOf(m.sender_id)); const {data,error}=await client.from('messages').insert({conversation_id:cid,sender_id:me.id,content:m.content,message_type:'text',fwd_name:orig}).select().single(); if(error){ toast(/fwd_name/.test(error.message||'')?NEED_SQL:'Пересылка: '+error.message); break; } ok++; if(String(current?.id)===String(cid)) appendMessage(data); } loadChats().catch(()=>{}); if(ok) toast('Переслано: '+ok); }
async function selAct(e){ const b=e.target.closest('[data-s]'); if(!b) return; const k=b.dataset.s;
  const msgs=[...document.querySelectorAll('#msgs .m.sel')].map(x=>msgMap.get(x.dataset.id)).filter(Boolean);
  if(k==='x') return selEnd(); if(!msgs.length) return;
  if(k==='copy'){ const t=msgs.map(m=>m.content||previewOf(m)).join('\n'); try{ await navigator.clipboard.writeText(t); toast('Скопировано'); }catch(_){ toast('Не удалось скопировать'); } return selEnd(); }
  if(k==='fwd'){ const tx=msgs.filter(m=>(!m.message_type||m.message_type==='text')&&!m.deleted_at); if(!tx.length) return toast('Пересылать можно только текстовые сообщения');
    fwdMulti=tx; fwdMsg=tx[0]; const list=chats.filter(c=>!c.gone||current?.id===c.id);
    $('fwd-list').innerHTML=list.map(c=>`<button type="button" data-fc="${esc(c.id)}">${esc(c.title)}${c.type==='group'?' · группа':''}</button>`).join(''); $('fwd-sheet').hidden=false; return selEnd(); }
  if(k==='del'){ const opts=[['Удалить у меня ('+msgs.length+')',async()=>{ for(const m of msgs){ const {error}=await client.rpc('hide_message',{msg:m.id}); if(error){ toast('Удаление: '+error.message); break; } hiddenIds.add(m.id); $('msgs').querySelector(`[data-id="${m.id}"]`)?.remove(); } loadChats().catch(()=>{}); selEnd(); },1]];
    if(msgs.every(m=>m.sender_id===me.id&&!m.deleted_at)) opts.push(['Удалить у всех ('+msgs.length+')',async()=>{ for(const m of msgs){ const {error}=await client.rpc('delete_message_for_all',{msg:m.id}); if(error){ toast('Удаление: '+error.message); break; } refreshMessage({id:m.id,deleted_at:new Date().toISOString(),content:''}); } loadChats().catch(()=>{}); selEnd(); },1]);
    choose('Удалить сообщения',opts); } }
/* --- Тихая отправка (кнопка в окне «Отправить позже») --- */
{ const o=openSchedule; openSchedule=async function(){ await o(); const sh=document.getElementById('when-sheet'); if(!sh||sh.querySelector('#sch-silent')) return; const b=document.createElement('button'); b.type='button'; b.id='sch-silent'; b.textContent='Отправить без звука'; sh.querySelector('.sheet-body').insertBefore(b,sh.querySelector('.when-c')); b.onclick=()=>{ sh.remove(); silentNext=true; $('composer').requestSubmit(); }; }; }
/* --- Скрытые чаты --- */
const hidList=()=>{ try{ return JSON.parse(pref('hidden','[]')); }catch(e){ return []; } };
const isHid=id=>hidList().includes(String(id));
const shaPin=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('kotak:'+s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hcRender(){ const box=$('hc-box'); if(!box) return; const pin=pref('hpin','');
  if(!pin){ box.innerHTML='<p>Придумай код (4–8 цифр)</p><input id="hc-in" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><button type="button" class="primary" id="hc-ok" style="margin-top:12px;width:100%">Задать код</button>'; $('hc-ok').onclick=async()=>{ const v=$('hc-in').value.trim(); if(!/^\d{4,8}$/.test(v)) return toast('Код: 4–8 цифр'); setPref('hpin',await shaPin(v)); hcUnlocked=true; hcRender(); toast('Код задан'); }; return; }
  if(!hcUnlocked){ box.innerHTML='<p>Введи код</p><input id="hc-in" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><button type="button" class="primary" id="hc-ok" style="margin-top:12px;width:100%">Открыть</button>'; $('hc-ok').onclick=async()=>{ const [n,until]=pref('hpin_try','0:0').split(':').map(Number); if(Date.now()<until) return toast('Слишком много попыток. Подожди 5 минут'); if(await shaPin($('hc-in').value.trim())===pin){ setPref('hpin_try','0:0'); hcUnlocked=true; hcRender(); } else { setPref('hpin_try',n>=4?'0:'+(Date.now()+300000):(n+1)+':0'); toast('Неверный код'); } }; return; }
  const hs=chats.filter(c=>isHid(c.id));
  box.innerHTML=(hs.length?hs.map(c=>`<div class="hc-it"><button type="button" data-hc="${esc(c.id)}">${esc(c.title)}</button><button type="button" data-un="${esc(c.id)}">Показать</button></div>`).join(''):'<p class="muted">Скрытых чатов нет</p>')+'<button type="button" class="primary" id="hc-reset" style="margin-top:14px;width:100%">Сбросить код и показать все чаты</button>';
  box.onclick=e=>{ const o=e.target.closest('[data-hc]'), u=e.target.closest('[data-un]');
    if(o){ const c=chats.find(x=>String(x.id)===o.dataset.hc); if(c){ closePage(); setTimeout(()=>{ setTab('chats'); openChat(c); },180); } }
    else if(u){ setPref('hidden',JSON.stringify(hidList().filter(x=>x!==u.dataset.un))); renderChats(); hcRender(); }
    else if(e.target.id==='hc-reset'){ if(!confirm('Все скрытые чаты вернутся в список, код будет удалён. Продолжить?')) return; setPref('hidden','[]'); setPref('hpin',''); hcUnlocked=false; renderChats(); hcRender(); } }; }
$('ch-hide').onclick=()=>{ const c=chatTarget; $('chat-sheet').hidden=true; if(!c) return; if(!pref('hpin','')) return toast('Сначала задай код: Настройки → Конфиденциальность → Скрытые чаты'); const l=hidList(); if(!l.includes(String(c.id))) l.push(String(c.id)); setPref('hidden',JSON.stringify(l)); if(current?.id===c.id) closeRoom(); renderChats(); toast('Чат скрыт'); };
/* --- Активные сеансы --- */
const devKey=()=>{ let k=''; try{ k=localStorage.getItem('kotak_dev')||''; if(!k){ k=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2)); localStorage.setItem('kotak_dev',k); } }catch(e){ k='x'+Math.random().toString(36).slice(2); } return k; };
const devId=()=>devKey()+':'+String(me?.id||'').slice(0,8);
function devName(){ const u=navigator.userAgent, app=window.Capacitor?.isNativePlatform?.()?'приложение':'браузер'; let os='Устройство'; if(/Android/.test(u)){ const m=u.match(/Android[^;]*;\s*([^)]+?)\)/); os='Android'+(m&&m[1]&&!/wv|Build/.test(m[1])?' · '+m[1].trim():''); } else if(/iPhone|iPad/.test(u)) os='iPhone/iPad'; else if(/Windows/.test(u)) os='Windows'; else if(/Mac/.test(u)) os='Mac'; else if(/Linux/.test(u)) os='Linux'; return os+' · '+app; }
async function devTick(){ if(!me) return; const key=devId(); try{ const {data,error}=await client.from('device_sessions').select('revoked').eq('id',key).maybeSingle(); if(error) return;
  if(data?.revoked){ try{ localStorage.removeItem('kotak_dev'); }catch(_){} await dropPush(); await client.auth.signOut({scope:'local'}); location.reload(); return; }
  await client.from('device_sessions').upsert({id:key,user_id:me.id,name:devName(),last_seen:new Date().toISOString()}); }catch(e){} }
setInterval(devTick,60000); setTimeout(devTick,5000);
async function sessRender(){ const box=$('ss-box'); if(!box) return; const {data,error}=await client.from('device_sessions').select('*').order('last_seen',{ascending:false}); if(error){ box.innerHTML=msg0(sqlErr(error)); return; }
  const mine=devId(); box.innerHTML=(data||[]).filter(x=>!x.revoked).map(x=>`<div class="ss-it"><div><b>${esc(x.name||'Устройство')}${x.id===mine?' · это устройство':''}</b><small>${esc(fmtWhen(new Date(x.last_seen)))}</small></div>${x.id===mine?'':`<button type="button" data-k="${esc(x.id)}">Завершить</button>`}</div>`).join('')||msg0('Пока нет данных'); }
/* --- Статус --- */
const ST_PRE=['🏠 Дома','💼 На работе','📚 Учусь','🚗 В дороге','🌴 В отпуске','😴 Сплю','🎮 Играю','🚫 Не беспокоить'], stMap={};
function stOf(uid){ const s=stMap[uid]; if(!s||!s.t) return ''; if(s.u&&Date.parse(s.u)<Date.now()) return ''; return s.t; }
async function loadStatus(chat){ if(!chat||chat.type!=='direct'||!chat.otherId) return; try{ const {data,error}=await client.from('profiles').select('id,status_text,status_until').eq('id',chat.otherId).maybeSingle(); if(error||!data) return; stMap[data.id]={t:data.status_text,u:data.status_until}; if(current?.id===chat.id) updateRoomStatus(); }catch(e){} }
function myStatus(){ if(!me?.status_text) return ''; if(me.status_until&&Date.parse(me.status_until)<Date.now()) return ''; return me.status_text; }
function stForm(){ return `<div class="st-pre">${ST_PRE.map(p=>`<button type="button" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div><input id="st-text" maxlength="60" placeholder="Свой статус" value="${esc(myStatus())}"><select id="st-dur"><option value="60">1 час</option><option value="240">4 часа</option><option value="today">До конца дня</option><option value="1440" selected>24 часа</option><option value="0">Не сбрасывать</option></select><div class="st-act"><button type="button" class="primary" id="st-save">Сохранить</button><button type="button" id="st-clear">Убрать</button></div>`; }
function stBind(){ const box=$('st-box'); if(!box) return; box.onclick=e=>{ const b=e.target.closest('[data-p]'); if(b) $('st-text').value=b.dataset.p; }; $('st-save').onclick=()=>stSave($('st-text').value.trim(),$('st-dur').value); $('st-clear').onclick=()=>{ $('st-text').value=''; stSave('','0'); }; }
async function stSave(t,dur){ let u=null; if(t&&dur!=='0'){ const d=new Date(); if(dur==='today') d.setHours(23,59,0,0); else d.setMinutes(d.getMinutes()+Number(dur)); u=d.toISOString(); } const {error}=await client.from('profiles').update({status_text:t||null,status_until:u}).eq('id',me.id); if(error) return toast(sqlErr(error)); me.status_text=t||null; me.status_until=u; toast(t?'Статус сохранён':'Статус убран'); }
/* --- GIF --- */
const GIPHY=()=>window.KOTAK_CONFIG?.GIPHY_KEY||'';
function gifHtml(m){ const u=String(m.content).slice(7); return `<div class="gifm"><img src="${esc(u)}" loading="lazy" decoding="async" alt="GIF"></div>`; }
function gifChip(d){ const add=()=>{ if(!d.isConnected||d.querySelector('.gif-tab')) return; const t0=d.querySelector('[data-t]'); if(!t0) return; const b=document.createElement('button'); b.type='button'; b.className=(t0.className||'')+' gif-tab'; b.textContent='GIF'; b.onclick=e=>{ e.stopPropagation(); d.remove(); gifOpen(); }; t0.parentElement.appendChild(b); }; add(); new MutationObserver(add).observe(d,{childList:true,subtree:true}); }
function gifOpen(){ if(!current) return; document.getElementById('gifp')?.remove(); const d=document.createElement('div'); d.id='gifp'; d.className='stkp';
  d.innerHTML='<div class="gifp-b"><div class="gifp-h"><input id="gif-q" type="search" placeholder="Поиск GIF" autocomplete="off"><button type="button" id="gif-x">✕</button></div><div class="gifp-g" id="gif-g"></div><small class="muted" style="padding:4px 12px">Powered by GIPHY</small></div>'; document.body.appendChild(d);
  const g=d.querySelector('#gif-g'), key=GIPHY(); let t=null;
  const load=async q=>{ if(!key){ g.innerHTML='<p class="muted" style="padding:16px">Чтобы включить GIF, получи бесплатный ключ на developers.giphy.com и впиши его в config.js как GIPHY_KEY.</p>'; return; } g.innerHTML='<p class="muted" style="padding:16px">Загрузка…</p>';
    try{ const u=q?`https://api.giphy.com/v1/gifs/search?api_key=${key}&q=${encodeURIComponent(q)}&limit=30&rating=pg-13`:`https://api.giphy.com/v1/gifs/trending?api_key=${key}&limit=30&rating=pg-13`; const j=await (await fetch(u)).json();
      g.innerHTML=(j.data||[]).map(x=>{ const p=x.images?.fixed_height_small?.url||x.images?.fixed_height?.url, s=x.images?.downsized_medium?.url||x.images?.original?.url; return p&&s?`<button type="button" data-u="${esc(s)}"><img decoding="async" src="${esc(p)}" loading="lazy" alt=""></button>`:''; }).join('')||'<p class="muted" style="padding:16px">Ничего не найдено</p>'; }catch(e){ g.innerHTML='<p class="muted" style="padding:16px">Не удалось загрузить</p>'; } };
  d.onclick=async e=>{ if(e.target===d||e.target.id==='gif-x'){ d.remove(); return; } const b=e.target.closest('[data-u]'); if(!b) return; d.remove(); await sendGif(b.dataset.u); };
  d.querySelector('#gif-q').addEventListener('input',e=>{ clearTimeout(t); t=setTimeout(()=>load(e.target.value.trim()),400); }); load(''); }
async function sendGif(u){ if(!/^https:\/\//.test(u)||!current) return; const row={conversation_id:current.id,sender_id:me.id,content:'[[gif]]'+u,message_type:'text'}; stampRow(row,current.id); const {data,error}=await client.from('messages').insert(row).select().single(); if(error) return toast('GIF: '+error.message); if(!msgMap.has(data.id)) appendMessage(data); loadChats().catch(()=>{}); }
/* --- Кэш сообщений: чат открывается мгновенно --- */
const mcKey=id=>'kotak_mc_'+id;
function mcSave(cid,data){ try{ const c=chats.find(x=>x.id===cid); if(!c||c.secure||!data) return; const rows=data.filter(m=>!m.once&&!m.expires_at&&!m.deleted_at).slice(0,60); localStorage.setItem(mcKey(cid),JSON.stringify(rows));
  const idx=JSON.parse(localStorage.getItem('kotak_mc_idx')||'[]').filter(x=>x!==cid); idx.unshift(cid); idx.slice(15).forEach(x=>localStorage.removeItem(mcKey(x))); localStorage.setItem('kotak_mc_idx',JSON.stringify(idx.slice(0,15))); }catch(e){ try{ Object.keys(localStorage).filter(k=>k.startsWith('kotak_mc_')).forEach(k=>localStorage.removeItem(k)); }catch(_){} } }
function mcRender(chat){ try{ if(selMode) selEnd(); if(chat.secure||!unrDone) return; const raw=localStorage.getItem(mcKey(chat.id)); if(!raw) return; const rows=JSON.parse(raw); if(!rows.length) return; const ms=$('msgs');
  ms.innerHTML=''; lastDay=''; lastSnd=null; msgMap=new Map(); reactions=[]; msAtBottom=true; rows.slice().reverse().forEach(m=>appendMessage(m,true)); unrDone=true; unreadFrom=0; ms.scrollTop=ms.scrollHeight; requestAnimationFrame(()=>{ ms.scrollTop=ms.scrollHeight; ms.classList.remove('init'); }); }catch(e){} }
function mcClear(){ try{ Object.keys(localStorage).filter(k=>k.startsWith('kotak_mc_')).forEach(k=>localStorage.removeItem(k)); }catch(e){} }
/* --- ГС: кэш ссылок и предзагрузка следующего --- */
const vUrls=new Map(), vPre=new Map();
async function vSigned(path){ const c=vUrls.get(path); if(c&&c.exp>Date.now()) return {data:{signedUrl:c.u},error:null}; const r=await client.storage.from('voice').createSignedUrl(path,3600); if(r.data) vUrls.set(path,{u:r.data.signedUrl,exp:Date.now()+3000000}); return r; }
function vTake(path){ const a=vPre.get(path); if(a){ vPre.delete(path); return a; } return null; }
async function vPrefetch(btn){ try{ if(!btn||vPre.has(btn.dataset.path)) return; const {data}=await vSigned(btn.dataset.path); if(!data) return; const a=new Audio(); a.preload='auto'; a.src=data.signedUrl; vPre.set(btn.dataset.path,a); if(vPre.size>3) vPre.delete(vPre.keys().next().value); }catch(e){} }
/* --- Бейдж непрочитанных --- */
function updateBadge(){ if(!me) return; let n=0; for(const c of chats){ if(isHid(c.id)) continue; n+=unreadOf(c)||0; } if(n===badgeN) return; badgeN=n;
  try{ if(n>0) navigator.setAppBadge?.(n); else navigator.clearAppBadge?.(); }catch(_){} try{ window.Capacitor?.Plugins?.Badge?.set?.({count:n}); }catch(_){} document.title=(n>0?'('+n+') ':'')+'SPHERA'; }
/* --- Мини-окно звонка --- */
{ const call=$('call'); if(call){ const mb=document.createElement('button'); mb.type='button'; mb.className='c-min'; mb.setAttribute('aria-label','Свернуть'); mb.innerHTML='<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'; call.appendChild(mb);
  mb.onclick=e=>{ e.stopPropagation(); call.classList.add('mini'); call.style.cssText=''; };
  let sx=0,sy=0,ox=0,oy=0,mv=false,dn=false;
  call.addEventListener('pointerdown',e=>{ if(!call.classList.contains('mini')) return; dn=true; mv=false; sx=e.clientX; sy=e.clientY; const r=call.getBoundingClientRect(); ox=r.left; oy=r.top; });
  call.addEventListener('pointermove',e=>{ if(!dn) return; const dx=e.clientX-sx, dy=e.clientY-sy; if(!mv&&Math.abs(dx)+Math.abs(dy)<8) return; mv=true; call.style.left=Math.max(4,Math.min(innerWidth-call.offsetWidth-4,ox+dx))+'px'; call.style.top=Math.max(4,Math.min(innerHeight-call.offsetHeight-4,oy+dy))+'px'; call.style.right='auto'; });
  call.addEventListener('pointerup',()=>{ if(!dn) return; dn=false; if(!mv&&call.classList.contains('mini')){ call.classList.remove('mini'); call.style.cssText=''; } });
  call.addEventListener('pointercancel',()=>{ dn=false; });
  new MutationObserver(()=>{ if(call.hidden){ call.classList.remove('mini'); call.style.cssText=''; } }).observe(call,{attributes:true,attributeFilter:['hidden']}); } }

/* ======== 0.57.1: Яндекс Музыка — карточка и встроенный плеер ======== */
const YM_RE=/https?:\/\/music\.yandex\.(?:ru|com|kz|by|uz|net)\/[^\s<>"']+/i;
function ymFind(t){ const m=String(t||'').match(YM_RE); if(!m) return null; const u=m[0].replace(/[.,;:!?)]+$/,''); let p; try{ p=new URL(u); }catch(e){ return null; }
  const seg=p.pathname.split('/').filter(Boolean), host='https://music.yandex.ru'; let kind='Ссылка', emb='', i;
  if((i=seg.indexOf('track'))>=0&&seg[i+1]){ kind='Трек'; if(seg[0]==='album'&&seg[1]) emb=`${host}/iframe/track/${seg[i+1]}/${seg[1]}`; }
  else if(seg[0]==='album'&&seg[1]){ kind='Альбом'; emb=`${host}/iframe/album/${seg[1]}`; }
  else if(seg[0]==='users'&&seg[2]==='playlists'&&seg[3]){ kind='Плейлист'; emb=`${host}/iframe/playlist/${seg[1]}/${seg[3]}`; }
  else if(seg[0]==='playlists') kind='Плейлист';
  else if(seg[0]==='artist') kind='Исполнитель';
  return {url:u,kind,emb,text:String(t).replace(m[0],'').trim()}; }
function ymHtml(m){ const y=ymFind(m.content);
  return (y.text?`<div class="ymt">${esc(y.text)}</div>`:'')+`<div class="ymc" data-url="${esc(y.url)}"><div class="ymc-h"><span class="ymc-i">♪</span><div><b>Яндекс Музыка</b><small>${y.kind}</small></div></div><div class="ymc-pl">${y.emb?`<button type="button" data-ym="play" data-emb="${esc(y.emb)}" data-h="${y.kind==='Трек'?'120':'380'}">▶ Слушать здесь</button>`:''}<button type="button" data-ym="open">Открыть в Яндекс Музыке</button></div></div>`; }
function ymOpen(u){ if(!/^https:\/\/music\.yandex\./i.test(u)) return; try{ window.open(u,window.Capacitor?.isNativePlatform?.()?'_system':'_blank','noopener'); }catch(e){ location.href=u; } }
function ymClick(b){ const card=b.closest('.ymc'); if(!card) return; const url=card.dataset.url;
  if(b.dataset.ym==='open') return ymOpen(url);
  const emb=b.dataset.emb||''; if(!/^https:\/\/music\.yandex\.ru\/iframe\//.test(emb)) return ymOpen(url);
  const box=card.querySelector('.ymc-pl'); box.innerHTML=`<iframe src="${esc(emb)}" width="100%" height="${Number(b.dataset.h)||120}" frameborder="0" allow="clipboard-write; autoplay" loading="lazy" style="border:0;border-radius:12px"></iframe><button type="button" data-ym="open">Открыть в Яндекс Музыке</button>`; }

/* ======== 0.64.17: Instagram — рилс смотрится прямо в переписке ======== */
const IG_RE=/https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)[^\s<>"']*/i;
const TT_RE=/https?:\/\/(?:(?:www|m|vm|vt)\.)?tiktok\.com\/[^\s<>"']+/i;
function igFind(t){ const s=String(t||''); let m=s.match(IG_RE);
  if(m){ const type=m[1].toLowerCase()==='reels'?'reel':m[1].toLowerCase(), url=`https://www.instagram.com/${type}/${m[2]}/`;
    return {url,name:'Instagram',kind:type==='p'?'Публикация':'Рилс',text:s.replace(m[0],'').trim()}; }
  m=s.match(TT_RE); if(!m) return null;
  const u=m[0].replace(/[.,!?)]+$/,''), id=(u.match(/\/(?:video|photo)\/(\d+)/)||[])[1];
  if(!id && !/\/\/(?:vm|vt)\.|\/t\//i.test(u)) return null;
  return {url:u,id,tt:true,name:'TikTok',kind:'Видео',text:s.replace(u,'').trim()}; }
async function ttId(g){ if(g.id) return g.id;
  try{ const r=await fetch('https://www.tiktok.com/oembed?url='+encodeURIComponent(g.url)); const id=String((await r.json()).embed_product_id||''); return /^\d+$/.test(id)?id:null; }catch(e){ return null; } }
const igPlayBtn=n=>`<button type="button" data-ig="play">▶ Смотреть здесь</button><button type="button" data-ig="open">Открыть в ${n}</button>`;
function igHtml(m){ const g=igFind(m.content);
  return (g.text?`<div class="ymt">${lnk(g.text)}</div>`:'')+`<div class="ymc igc" data-url="${esc(g.url)}"><div class="ymc-h"><span class="ymc-i">▶</span><div><b>${g.name}</b><small>${g.kind}</small></div></div><div class="ymc-pl">${igPlayBtn(g.name)}</div></div>`; }
function igClose(){ const v=$('ig-view'); if(!v) return false; v.remove(); return true; }
async function igClick(b){ const card=b.closest('.igc'); if(!card) return; const g=igFind(card.dataset.url); if(!g) return;
  const out=()=>window.open(g.url,IS_NATIVE?'_system':'_blank','noopener');
  if(b.dataset.ig==='open') return void out();
  igClose(); document.activeElement?.blur();
  let src=g.url+'embed/';
  if(g.tt){ const id=await ttId(g); if(!id){ toast('Не удалось открыть здесь. Нажмите «Открыть в TikTok»'); return; }
    src=`https://www.tiktok.com/player/v1/${id}?autoplay=1&rel=0&description=1`; igClose(); }
  const v=document.createElement('div'); v.id='ig-view'; v.className='igv';
  v.innerHTML=`<div class="igv-top"><button type="button" aria-label="Закрыть"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span>${g.name}</span></div><iframe src="${esc(src)}" title="${g.name}"${g.tt?' style="background:#000"':''} sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe><button type="button" class="igv-out">Открыть в ${g.name}</button>`;
  v.querySelector('.igv-top button').onclick=()=>history.back();
  v.querySelector('.igv-out').onclick=out;
  history.pushState({ig:1},''); document.body.appendChild(v); }

/* ======== 0.58.0: истории как в Telegram — лента кружков, плеер, редактор с превью, приватность ======== */
let svPushed=false, ctMap=new Map(), ctOk=false; const ctProf={}; const stProf={}, stSeenViews=new Set(), stNoPoster=new Set(); let stMuted=false, stDraft=null;
const STDUR=5000, STPRIV={all:'Все',chats:'Только мои контакты',nobody:'Никто'};
const stPosterOf=p=>p+'.jpg';
async function stPrefetch(list){
  const need=[], posters=new Set(); (list||[]).forEach(x=>{ if(!x.media_path) return; [x.media_path,x.kind==='video'?stPosterOf(x.media_path):null].forEach(p=>{ if(!p||stNoPoster.has(p)) return; const c=urlStories.get(p); if(c&&c.exp>Date.now()) return; need.push(p); if(p!==x.media_path) posters.add(p); }); });
  if(!need.length) return;
  try{ const {data}=await client.storage.from('stories').createSignedUrls(need,3600); (data||[]).forEach(r=>{ if(r.signedUrl&&!r.error) urlStories.set(r.path,{url:r.signedUrl,exp:Date.now()+3300000}); else if(posters.has(r.path)) stNoPoster.add(r.path); }); }catch(e){}
}
const stPosterUrl=x=>{ const c=x.media_path&&urlStories.get(stPosterOf(x.media_path)); return c&&c.exp>Date.now()?c.url:''; };
function stOrder(){
  const sn=seenSet();
  return Object.keys(storiesBy).filter(u=>u!==me.id&&storiesBy[u]?.length).map(u=>{ const l=storiesBy[u]; return {u,l,fresh:!l.every(x=>sn.has(x.id)),t:l[l.length-1].created_at}; }).sort((a,b)=>(b.fresh-a.fresh)||(a.t<b.t?1:-1));
}
const stNameOf=u=>u===me.id?(me.display_name||me.username):(stProf[u]?.display_name||stProf[u]?.username||storyNameOf(u));
const stAvOf=u=>u===me.id?(me.avatar_url||''):(stProf[u]?.avatar_url||'');
async function loadStoriesMap(){
  if(!me||!client||Date.now()-lastStories<20000) return; lastStories=Date.now();
  const {data,error}=await client.from('stories').select('*').gt('created_at',new Date(Date.now()-864e5).toISOString()).order('created_at',{ascending:true});
  if(error){ storiesBy={}; renderStRow(); return; }
  const m={}; (data||[]).forEach(x=>{ if(ctOk&&x.user_id!==me.id&&!ctMap.has(x.user_id)) return; (m[x.user_id]=m[x.user_id]||[]).push(x); });
  const same=JSON.stringify(Object.keys(m).map(k=>[k,m[k].map(x=>x.id)]))===JSON.stringify(Object.keys(storiesBy).map(k=>[k,storiesBy[k].map(x=>x.id)]));
  storiesBy=m;
  const ids=Object.keys(m).filter(u=>u!==me.id&&!stProf[u]);
  if(ids.length){ try{ const {data:ps}=await client.from('profiles').select('id,username,display_name,avatar_url').in('id',ids); (ps||[]).forEach(p=>stProf[p.id]=p); }catch(e){} }
  renderStRow(); if(!same) renderChats();
  stPrefetch(data||[]);
}
function renderStRow(){
  const el=$('st-row'); if(!el||!me) return; el.hidden=!!$('q').value.trim();
  const mine=storiesBy[me.id]||[], sn=seenSet(), mn=mine.length&&!mine.every(x=>sn.has(x.id)), sl=el.scrollLeft;
  let h=`<button type="button" class="str-i" data-sr="me"><div class="str-r ${mine.length?(mn?'new':'seen'):'none'}"><div class="str-av">${avatar(stNameOf(me.id),false,stAvOf(me.id))}</div><i class="str-plus" data-sr="add">+</i></div><span class="n">Моя история</span></button>`;
  stOrder().forEach(o=>{ const nm=stNameOf(o.u); h+=`<button type="button" class="str-i" data-sr="${esc(o.u)}"><div class="str-r ${o.fresh?'new':'seen'}"><div class="str-av">${avatar(nm,false,stAvOf(o.u))}</div></div><span class="n">${esc(nm)}</span></button>`; });
  el.innerHTML=h; el.scrollLeft=sl;
}
$('st-row').onclick=e=>{
  const b=e.target.closest('[data-sr]'); if(!b) return; const k=b.dataset.sr;
  if(k==='add') return openStoryNew();
  const u=k==='me'?me.id:k, l=storiesBy[u]; if(!l?.length) return k==='me'?openStoryNew():null;
  const sn=seenSet(); let i=l.findIndex(x=>!sn.has(x.id)); if(i<0) i=0; openStory(l,i,{name:stNameOf(u),own:u===me.id});
};
$('q').addEventListener('input',()=>{ try{ renderStRow(); }catch(e){} });
function stEntry(uid,list,name){ return {uid,list,own:uid===me.id,name:name||stNameOf(uid),av:stAvOf(uid)}; }
function openStory(list,i,opts){
  if(!list?.length) return; opts=opts||{}; const uid=list[0].user_id; let q=null,u=-1;
  if(!opts.single){ q=[]; if(storiesBy[me.id]?.length) q.push(stEntry(me.id,storiesBy[me.id])); stOrder().forEach(o=>q.push(stEntry(o.u,o.l))); u=q.findIndex(x=>x.uid===uid); }
  if(u<0){ q=[stEntry(uid,list,opts.name)]; u=0; }
  stView={q,u,i:Math.min(i||0,q[u].list.length-1),raf:0};
  let ov=document.getElementById('sv'); if(!ov){ ov=document.createElement('div'); ov.id='sv'; ov.className='sv'; document.body.appendChild(ov); svBind(ov); }
  ov.hidden=false; if(!svPushed){ history.pushState({sv:1},''); svPushed=true; } svShow();
}
function svBind(ov){
  ov.onclick=e=>{ const a=e.target.closest('[data-sv]'); if(!a) return; const k=a.dataset.sv;
    if(k==='close') closeStory(); else if(k==='del') deleteStory(); else if(k==='views') svViews(); else if(k==='heart'){ stSend('','❤️').then(ok=>{ if(ok){ const h=document.createElement('div'); h.className='svpop'; h.textContent='❤️'; ov.appendChild(h); setTimeout(()=>h.remove(),900); } }); } else if(k==='send') svReply();
    else if(k==='snd'){ stMuted=!stMuted; if(stView?.vid) stView.vid.muted=stMuted||!!stView.x?.music_path; a.classList.toggle('off',stMuted); if(stView?.aud){ stView.aud.muted=stMuted; if(!stMuted) stPlayAud(stView); } } else if(k==='x'){ document.getElementById('svs')?.remove(); svPause(false); } };
  ov.onpointerdown=e=>{ if(e.target.closest('button,input,.svsh,.svrb')) return; ov._p={x:e.clientX,y:e.clientY,hold:false}; clearTimeout(ov._h); ov._h=setTimeout(()=>{ if(ov._p){ ov._p.hold=true; svPause(true); } },220); };
  const end=(e,cancel)=>{ const p=ov._p; ov._p=null; clearTimeout(ov._h); if(!p) return; if(p.hold) svPause(false); if(cancel) return;
    const dx=e.clientX-p.x, dy=e.clientY-p.y, ax=Math.abs(dx), ay=Math.abs(dy);
    if(dy>90&&ay>ax) return closeStory(); if(ax>70&&ax>ay) return dx<0?svUser(1):svUser(-1); if(p.hold||ax>25||ay>25) return;
    const r=ov.getBoundingClientRect(); (e.clientX-r.left)<r.width*.3?svPrev():svNext(); };
  ov.onpointerup=e=>end(e,false); ov.onpointercancel=e=>end(e,true);
}
function stStopAud(s){ if(s&&s.aud){ s.aud.pause(); s.aud.removeAttribute('src'); s.aud=null; } }
function stPlayAud(s){ const a=s.aud; if(!a||!a.src||!s.ready||s.paused) return; if(!stMuted) window.sphMusicPause?.(); a.muted=stMuted; a.play().catch(e=>{ if(s.aud===a&&e.name==='NotAllowedError'){ stMuted=true; document.querySelector('#sv [data-sv=snd]')?.classList.add('off'); } }); }
function svPause(p){ const s=stView; if(!s) return; s.paused=p; if(s.aud){ if(p) s.aud.pause(); else stPlayAud(s); } if(s.vid){ if(p) s.vid.pause(); else s.vid.play().catch(()=>{}); } document.getElementById('sv')?.classList.toggle('hold',p); }
document.addEventListener('visibilitychange',()=>{ if(stView&&!document.getElementById('svs')) svPause(document.hidden); });
function svShow(){
  const ov=document.getElementById('sv'), s=stView; if(!ov||!s) return; cancelAnimationFrame(s.raf);
  const E=s.q[s.u], list=E.list, x=list[s.i]; stStopAud(s); stopSong(); Object.assign(s,{list,own:E.own,name:E.name,t:0,last:0,dur:STDUR,paused:false,ready:false,vid:null,x}); ov.classList.remove('hold'); markSeen(x.id);
  if(!E.own&&!stSeenViews.has(x.id)){ stSeenViews.add(x.id); client.from('story_views').insert({story_id:String(x.id),viewer_id:me.id}).then(()=>{},()=>{}); }
  const bars=list.map((_,k)=>`<i class="${k<s.i?'d':k===s.i?'c':''}"><u></u></i>`).join('');
  if(x.music_path){ s.aud=new Audio(); s.aud.loop=true; if(x.kind!=='video') s.dur=15000; }
  const isV=x.kind==='video', body=x.kind==='text'?`<div class="svt" style="background:${stBg(x.bg)}"><p>${esc(x.text||'')}</p></div>`:`<div class="svm" id="sv-m"></div>${x.text?`<div class="svc">${esc(x.text)}</div>`:''}<div class="svl" id="sv-l"><i></i></div>`;
  ov.innerHTML=`<div class="svp">${bars}</div><div class="svh">${avatar(E.name,false,E.av)}<div class="svn"><b>${esc(E.name)}</b><span>${stAge(x)<DAY?stAgo(x):stWhen(x)}${x.music_path?' · ♪ '+esc(x.music_title||'Музыка'):''}</span></div>${isV||x.music_path?`<button type="button" data-sv="snd" class="${stMuted?'off':''}" aria-label="Звук"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="w" d="M16 8.500a5 5 0 0 1 0 7M18.500 6a8.500 8.500 0 0 1 0 12"/></svg></button>`:''}${E.own?`<button type="button" data-sv="del" aria-label="Удалить">${icn('trash')}</button>`:''}<button type="button" data-sv="close" aria-label="Закрыть">${icn('close')}</button></div>${body}${E.own?`<div class="svb"><button type="button" data-sv="views" id="sv-v">${icn('eye')}<b>0</b></button></div>`:`<div class="svb svrb"><input id="sv-rp" maxlength="500" placeholder="Ответить…" autocomplete="off"><button type="button" data-sv="send" id="sv-snd" hidden>➤</button><button type="button" data-sv="heart" aria-label="Нравится">❤️</button></div>`}`;
  { const ri=document.getElementById('sv-rp'); if(ri){ ri.onfocus=()=>svPause(true); ri.onblur=()=>setTimeout(()=>{ if(document.activeElement!==ri&&!document.getElementById('svs')) svPause(false); },150); ri.oninput=()=>{ const b=document.getElementById('sv-snd'); if(b) b.hidden=!ri.value.trim(); }; ri.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); svReply(); } }; } }
  if(E.own) client.from('story_views').select('viewer_id',{count:'exact',head:true}).eq('story_id',String(x.id)).then(r=>{ const b=document.querySelector('#sv-v b'); if(b&&s.x===x&&typeof r.count==='number') b.textContent=r.count; },()=>{});
  const go=()=>{ if(stView!==s||s.x!==x) return; s.ready=true; document.getElementById('sv-l')?.remove(); stPlayAud(s); };
  if(s.aud){ const a=s.aud; storyUrl(x.music_path).then(u=>{ if(s.aud===a){ a.src=u; stPlayAud(s); } }).catch(()=>{}); }
  if(x.kind==='text') go();
  else{
    const m=document.getElementById('sv-m'), cached=urlStories.get(x.media_path), pu=isV?stPosterUrl(x):'';
    if(pu){ const im=new Image(); im.className='svpo'; im.src=pu; m.appendChild(im); }
    (cached&&cached.exp>Date.now()?Promise.resolve(cached.url):storyUrl(x.media_path)).then(u=>{
      if(stView!==s||s.x!==x) return;
      if(isV){ const v=document.createElement('video'); v.className='svv'; v.playsInline=true; v.setAttribute('playsinline',''); v.preload='auto'; v.muted=stMuted||!!x.music_path; if(!v.muted) window.sphMusicPause?.(); v.src=u; s.vid=v; m.appendChild(v);
        v.addEventListener('playing',()=>{ v.classList.add('on'); go(); }); v.addEventListener('waiting',()=>{ if(s.x===x) document.getElementById('sv-l')||m.insertAdjacentHTML('afterend','<div class="svl" id="sv-l"><i></i></div>'); });
        v.addEventListener('ended',()=>{ if(stView===s&&s.x===x) svNext(); }); v.addEventListener('error',()=>{ m.textContent='Файл недоступен'; go(); });
        v.play().catch(()=>{ v.muted=true; stMuted=true; document.querySelector('#sv [data-sv=snd]')?.classList.add('off'); v.play().catch(()=>{}); });
      } else { const im=new Image(); im.decoding='async'; im.alt='История'; im.onload=()=>{ m.innerHTML=''; m.appendChild(im); go(); }; im.onerror=()=>{ m.textContent='Файл недоступен'; go(); }; im.src=u; }
    }).catch(()=>{ const m2=document.getElementById('sv-m'); if(m2) m2.textContent='Файл недоступен'; go(); });
  }
  const nx=list[s.i+1]||(s.q[s.u+1]&&s.q[s.u+1].list[0]); if(nx&&nx.media_path){ stPrefetch([nx]).then(()=>{ const c=urlStories.get(nx.media_path); if(!c) return; if(nx.kind==='image'){ new Image().src=c.url; } else if(nx.kind==='video'){ const pv=document.createElement('video'); pv.preload='auto'; pv.muted=true; pv.src=c.url; s.pre=pv; const pu2=stPosterUrl(nx); if(pu2) new Image().src=pu2; } }); }
  s.raf=requestAnimationFrame(svTick);
}
const stAgo=x=>{ const m=Math.floor(stAge(x)/6e4); return m<1?'только что':m<60?m+' мин назад':Math.floor(m/60)+' ч назад'; };
function svTick(ts){
  const s=stView; if(!s) return; s.raf=requestAnimationFrame(svTick);
  if(s.paused||!s.ready){ s.last=ts; return; }
  const v=s.vid; let p; if(v&&v.duration>0&&isFinite(v.duration)) p=v.currentTime/v.duration; else { s.t+=ts-(s.last||ts); p=s.t/s.dur; } s.last=ts;
  const u=document.querySelector('#sv .svp i.c u'); if(u) u.style.transform='scaleX('+Math.min(1,p)+')';
  if(p>=1&&!(v&&!v.ended&&v.duration>0&&p<.999)) svNext();
}
function stFirstUnseen(l){ const sn=seenSet(); const i=l.findIndex(x=>!sn.has(x.id)); return i<0?0:i; }
function svNext(){ const s=stView; if(!s) return; if(s.i<s.list.length-1){ s.i++; svShow(); } else svUser(1); }
function svPrev(){ const s=stView; if(!s) return; if(s.i>0){ s.i--; svShow(); } else if(s.u>0){ s.u--; s.i=0; svShow(); } else { s.i=0; svShow(); } }
function svUser(d){ const s=stView; if(!s) return; const u=s.u+d; if(u<0) return; if(u>=s.q.length) return closeStory(); s.u=u; s.i=d>0?stFirstUnseen(s.q[u].list):0; svShow(); }
function closeStory(){ const ov=document.getElementById('sv'), s=stView; if(s){ cancelAnimationFrame(s.raf); try{ s.vid&&(s.vid.pause(),s.vid.removeAttribute('src'),s.vid.load()); }catch(e){} } if(ov){ ov.hidden=true; ov.innerHTML=''; ov.classList.remove('hold'); } stView=null; renderChats(); try{ renderStRow(); }catch(e){} }
async function svViews(){
  const s=stView; if(!s?.x) return; svPause(true); document.getElementById('svs')?.remove();
  const sh=document.createElement('div'); sh.id='svs'; sh.className='svsh'; sh.innerHTML=`<div class="svsc"><div class="svst"><b>Просмотры</b><button type="button" data-sv="x" aria-label="Закрыть">${icn('close')}</button></div><div id="svs-l" class="muted" style="padding:14px">Загружаю…</div></div>`; document.getElementById('sv').appendChild(sh);
  try{ const {data,error}=await client.from('story_views').select('viewer_id,created_at').eq('story_id',String(s.x.id)).order('created_at',{ascending:false}).limit(100); if(error) throw error;
    const ids=(data||[]).map(r=>r.viewer_id); let ps=[]; if(ids.length){ const r=await client.from('profiles').select('id,username,display_name,avatar_url').in('id',ids); ps=r.data||[]; }
    const L=document.getElementById('svs-l'); if(!L) return; L.className=''; L.style.padding='0';
    L.innerHTML=ids.length?data.map(r=>{ const p=ps.find(x=>x.id===r.viewer_id)||{}; const nm=p.display_name||p.username||'Пользователь'; return `<div class="svr">${avatar(nm,false,p.avatar_url||'')}<span>${esc(nm)}</span><small>${new Date(r.created_at).toLocaleTimeString(LC,{hour:'2-digit',minute:'2-digit'})}</small></div>`; }).join(''):'<p class="muted" style="padding:18px">Пока никто не смотрел</p>';
  }catch(e){ const L=document.getElementById('svs-l'); if(L) L.textContent='Не загрузилось: '+(e.message||e)+' (выполни SQL v34)'; }
}
async function deleteStory(){
  const s=stView, x=s?.x; if(!x||!s.own) return; svPause(true); if(!confirm('Удалить эту историю?')){ svPause(false); return; }
  try{
    const {error}=await client.from('stories').delete().eq('id',x.id); if(error) throw error;
    if(x.media_path) client.storage.from('stories').remove(x.kind==='video'?[x.media_path,stPosterOf(x.media_path)]:[x.media_path]).catch(()=>{});
    if(x.music_path) client.storage.from('stories').remove([x.music_path]).catch(()=>{});
    closeStory(); lastStories=0; await loadMyStories(); loadStoriesMap().catch(()=>{}); toast('История удалена');
  }catch(e){ svPause(false); toast('Не удалилось: '+(e.message||e)); }
}
async function loadMyStories(){
  if(!me||!client) return;
  const {data,error}=await client.from('stories').select('*').eq('user_id',me.id).order('created_at',{ascending:false});
  if(error){ myStories=[]; renderStories(error.message); return; }
  myStories=(data||[]).filter(x=>stAge(x)<ARCH); await stPrefetch(myStories); renderStories(); cleanupStories().catch(()=>{});
}
{ const _rs=renderStories; renderStories=function(err){ _rs(err); setTimeout(()=>{ document.querySelectorAll('#st-grid .stm[data-k=video]').forEach(el=>{ const x=(($('st-grid')._list||[])[+el.closest('.stt')?.dataset.i]); const pu=x&&stPosterUrl(x); if(pu){ el.innerHTML=''; el.style.backgroundImage=`url("${pu}")`; } }); },0); }; }
$('st-grid').onclick=e=>{ const b=e.target.closest('.stt'); if(!b) return; openStory($('st-grid')._list,+b.dataset.i,{single:true,own:true,name:stNameOf(me.id)}); };
/* ---- редактор новой истории ---- */
function stRenderStage(){
  const d=stDraft, st=$('sted-stage'); if(!st) return; const cap=$('stn-cap');
  if(d.text){ st.innerHTML=`<div class="sted-t" style="background:${stBgs[d.bg]}"><textarea id="stn-text" maxlength="200" placeholder="Напишите что-нибудь…">${esc(d.txt||'')}</textarea></div><div class="sted-pal">${stBgs.map((g,i)=>`<button type="button" data-e="bg" data-i="${i}" class="${i===d.bg?'on':''}" style="background:${g}"></button>`).join('')}</div>`; $('stn-text').oninput=e=>{ d.txt=e.target.value; }; }
  else if(d.file){ st.innerHTML=`<div class="sted-m">${d.video?`<video src="${d.url}" autoplay loop muted playsinline></video>`:`<img decoding="async" src="${d.url}" alt="">`}</div>`; }
  else st.innerHTML=`<div class="sted-empty"><button type="button" data-e="file">${icn('photo')}<span>Фото или видео</span></button><button type="button" data-e="text"><b>Aa</b><span>Текстовая история</span></button></div>`;
  cap.hidden=!d.file; $('stn-go').disabled=!(d.file||d.text);
}
function openStoryNew(){
  stFile=null; stDraftMusicOff(); if(stDraft?.url) URL.revokeObjectURL(stDraft.url); stDraft={file:null,url:'',video:false,bg:0,text:false,txt:''}; document.getElementById('stn')?.remove();
  stopSong();
  const d=document.createElement('div'); d.id='stn'; d.className='sted';
  d.innerHTML=`<div class="sted-top"><button type="button" data-e="x" aria-label="Закрыть">${icn('close')}</button><b>Новая история</b><button type="button" class="sted-priv" data-e="priv" id="sted-priv"></button></div><div class="sted-stage" id="sted-stage"></div><div class="sted-bot"><input id="stn-cap" maxlength="200" placeholder="Добавить подпись…" hidden><div class="sted-mus" id="stn-mus"></div><input type="file" id="stn-mus-in" accept="audio/*" hidden><div class="sted-row"><button type="button" data-e="file">${icn('photo')}<span>Галерея</span></button><button type="button" data-e="text"><b>Aa</b><span>Текст</span></button><button type="button" class="sted-go" id="stn-go" data-e="go" disabled>Опубликовать</button></div></div><input type="file" id="stn-in" accept="image/*,video/*" hidden>`;
  document.body.appendChild(d); stRenderStage(); stMusPaint();
  $('stn-mus-in').onchange=e=>{ let f=e.target.files[0]; e.target.value=''; if(!f||!stDraft) return; f=asAudio(f); if(!f.type.startsWith('audio/')) return toast('Это не аудиофайл'); if(f.size>15*1024*1024) return toast('Песня больше 15 МБ'); stDraftMusicOff(); stDraft.music=f; const a=new Audio(URL.createObjectURL(f)); a.loop=true; stDraft.aud=a; a.play().catch(()=>{}); stMusPaint(); };
  const pv=()=>{ $('sted-priv').textContent='Видят: '+(STPRIV[me.story_privacy||'all']||'Все'); }; pv();
  d.onclick=async e=>{ const a=e.target.closest('[data-e]'); if(!a) return; const k=a.dataset.e;
    if(k==='x') closeStn(); else if(k==='mus') $('stn-mus-in').click(); else if(k==='musx'){ stDraftMusicOff(); stMusPaint(); } else if(k==='file') $('stn-in').click(); else if(k==='text'){ stDraft.text=true; stDraft.file=null; stRenderStage(); $('stn-text')?.focus(); }
    else if(k==='bg'){ stDraft.bg=+a.dataset.i; stRenderStage(); } else if(k==='go') publishStory(a);
    else if(k==='priv'){ const ord=['all','chats','nobody'], nv=ord[(ord.indexOf(me.story_privacy||'all')+1)%3]; const {error}=await client.from('profiles').update({story_privacy:nv}).eq('id',me.id); if(error) return toast('Не сохранено: '+error.message+' (выполни SQL v34)'); me.story_privacy=nv; pv(); } };
  $('stn-in').onchange=e=>{ let f=e.target.files[0]; e.target.value=''; if(!f) return;
    /* 0.64.23: некоторые телефоны отдают видео без типа — определяем по расширению */
    if(!f.type){ const t={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm','3gp':'video/3gpp',mkv:'video/x-matroska',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[(f.name||'').split('.').pop().toLowerCase()]; if(t) f=new File([f],f.name,{type:t}); }
    if(!f.type.startsWith('image/')&&!f.type.startsWith('video/')) return toast('Только фото или видео'); if(f.type.startsWith('video/')&&f.size>50*1024*1024) return toast('Видео больше 50 МБ. Выберите покороче.');
    if(stDraft.url) URL.revokeObjectURL(stDraft.url); stDraft.file=f; stDraft.url=URL.createObjectURL(f); stDraft.video=f.type.startsWith('video/'); stDraft.text=false; stFile=f; stRenderStage(); };
  $('stn-in').click();
}
function stDraftMusicOff(){ const d=stDraft; if(!d) return; if(d.aud){ d.aud.pause(); URL.revokeObjectURL(d.aud.src); d.aud=null; } d.music=null; }
function stMusPaint(){ const el=$('stn-mus'); if(!el) return; const m=stDraft?.music; el.innerHTML=`<button type="button" data-e="mus">♪ <span>${m?esc(m.name):'Добавить музыку'}</span></button>${m?`<button type="button" data-e="musx" aria-label="Убрать музыку">${icn('close')}</button>`:''}`; }
function closeStn(){ stDraftMusicOff(); if(stDraft?.url) URL.revokeObjectURL(stDraft.url); stDraft=null; stFile=null; document.getElementById('stn')?.remove(); }
async function stMakePoster(file){
  return new Promise(res=>{ const u=URL.createObjectURL(file), v=document.createElement('video'); let done=false; const fin=b=>{ if(done) return; done=true; URL.revokeObjectURL(u); res(b); };
    v.muted=true; v.playsInline=true; v.preload='auto';
    v.onloadeddata=()=>{ try{ v.currentTime=Math.min(.3,(v.duration||1)/2); }catch(e){ fin(null); } };
    v.onseeked=()=>{ try{ const w=v.videoWidth,h=v.videoHeight; if(!w) return fin(null); const k=Math.min(1,720/Math.max(w,h)), c=document.createElement('canvas'); c.width=Math.round(w*k); c.height=Math.round(h*k); c.getContext('2d').drawImage(v,0,0,c.width,c.height); c.toBlob(b=>fin(b),'image/jpeg',.8); }catch(e){ fin(null); } };
    v.onerror=()=>fin(null); setTimeout(()=>fin(null),7000); v.src=u; });
}
async function publishStory(btn){
  const d=stDraft; if(!d) return; const f=d.file, text=d.text?($('stn-text')?.value||'').trim():($('stn-cap')?.value||'').trim();
  if(!f&&!text) return toast('Напишите текст или выберите фото/видео');
  btn.disabled=true; btn.textContent='Публикую…'; let path=null, mpath=null; d.aud?.pause();
  try{
    const row={user_id:me.id,kind:'text',text:text||null,bg:stBgs[d.bg]||stBgs[0]};
    if(f){
      const isImg=f.type.startsWith('image/'); let blob=f, type=f.type, ext;
      if(isImg){ blob=await resizeJpeg(f); type='image/jpeg'; ext='jpg'; } else ext=((f.name||'').split('.').pop()||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'mp4';
      path=`${me.id}/${Date.now()}.${ext}`;
      const up=await client.storage.from('stories').upload(path,blob,{contentType:type}); if(up.error) throw up.error;
      if(!isImg){ const pb=await stMakePoster(f); if(pb) await client.storage.from('stories').upload(stPosterOf(path),pb,{contentType:'image/jpeg'}); }
      row.kind=isImg?'image':'video'; row.media_path=path; row.bg=null;
    }
    if(d.music){ const ext=(d.music.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'mp3'; mpath=`${me.id}/${Date.now()}_m.${ext}`;
      const um=await client.storage.from('stories').upload(mpath,d.music,{contentType:d.music.type}); if(um.error) throw um.error;
      row.music_path=mpath; row.music_title=d.music.name.replace(/\.[^.]+$/,'').slice(0,80); }
    const {error}=await client.from('stories').insert(row); if(error) throw error;
    closeStn(); stTab='pub'; document.querySelectorAll('#ptabs button').forEach(x=>x.classList.toggle('on',x.dataset.p==='pub'));
    lastStories=0; await loadMyStories(); loadStoriesMap().catch(()=>{}); toast('История опубликована');
  }catch(e){ const junk=[path,path&&stPosterOf(path),mpath].filter(Boolean); if(junk.length) client.storage.from('stories').remove(junk).catch(()=>{}); toast('Не опубликовано: '+(e.message||e)); btn.disabled=false; btn.textContent='Опубликовать'; }
}
/* настройка: кто видит мои истории */
PVL.story_privacy=STPRIV;
SETTINGS.push(radioPage('pv-story','Кто видит мои истории','story_privacy',[['all','Все'],['chats','Только мои контакты'],['nobody','Никто']],'«Только мои контакты»: истории увидят только те, кого ты добавил в контакты. «Никто»: видишь только ты. Заблокированные не видят истории. Проверяется на сервере.'));
{ const pr=SETTINGS.find(s=>s.id==='privacy'); if(pr&&!pr.rows.some(r=>r.go==='pv-story')) pr.rows.splice(Math.max(0,pr.rows.findIndex(r=>r.go==='pv-write')+1),0,{t:'Кто видит мои истории',vf:()=>STPRIV[me?.story_privacy||'all']||'Все',go:'pv-story'}); }

/* ======== 0.59.0: контакты как в Telegram, истории только контактов, ответы и реакции, «назад» в плеере ======== */
function closeStory(){ if(svPushed){ history.back(); return; } closeStoryCore(); }
function svPop(){ if(!svPushed) return false; svPushed=false; closeStoryCore(); return true; }
async function svReply(){ const i=document.getElementById('sv-rp'); const t=(i?.value||'').trim(); if(!t) return; if(await stSend(t,'')){ i.value=''; i.blur(); const b=document.getElementById('sv-snd'); if(b) b.hidden=true; } }
async function stSend(text,emoji){
  const s=stView, E=s?.q?.[s.u], x=s?.x; if(!x||!E||E.own) return false;
  try{
    let cid=chats.find(c=>c.type==='direct'&&c.otherId===E.uid)?.id;
    if(!cid){ const r=await client.rpc('create_direct_conversation',{target_user_id:E.uid}); if(r.error) throw r.error; cid=r.data; }
    const ctx=x.text?('«'+x.text.slice(0,40)+(x.text.length>40?'…':'')+'»'):(x.kind==='video'?'видео':'фото');
    const row={conversation_id:cid,sender_id:me.id,content:(emoji?emoji+' Реакция на историю ':'↩️ Ответ на историю ')+ctx+(text?'\n'+text:''),message_type:'text'}; stampRow(row,cid);
    const {error}=await client.from('messages').insert(row); if(error) throw error;
    loadChats().catch(()=>{}); toast(emoji?'Реакция отправлена':'Ответ отправлен'); return true;
  }catch(e){ toast('Не отправлено: '+(e.message||e)); return false; }
}
/* контакты */
const ctName=id=>{ const r=ctMap.get(id); const f=r?[r.first_name,r.last_name].filter(Boolean).join(' '):''; return f||nicks.get(id)||ctProf[id]?.display_name||ctProf[id]?.username||'Пользователь'; };
async function ctFetchProfiles(ids){ ids=ids.filter(id=>id&&!ctProf[id]); if(!ids.length) return; try{ const {data}=await client.from('profiles').select('id,username,display_name,avatar_url').in('id',ids); (data||[]).forEach(p=>ctProf[p.id]=p); }catch(e){} }
async function loadContacts(){
  if(!me||!client) return; const {data,error}=await client.from('contacts').select('*');
  if(error){ ctOk=false; return; } ctOk=true; ctMap=new Map((data||[]).map(r=>[r.contact_id,r]));
  await ctFetchProfiles([...ctMap.keys()]); renderContacts(); lastStories=0; loadStoriesMap().catch(()=>{});
}
{ const _ln=loadNicks; loadNicks=async function(){ await _ln(); await loadContacts().catch(()=>{}); }; }
function renderContacts(){
  const q=userQuery(); let html;
  if(q.length>=2){
    html='<li class="sec">Результаты поиска</li>'+((contactHits||[]).map(u=>`<li><button class="item${vipOf(u.username)?' owner-item'+pinkCls(vipOf(u.username)):''}" data-user="${u.id}">${avatar(u.display_name||u.username,online.has(u.id),u.avatar_url,vipOf(u.username),u.id)}<div class="meta"><div class="name">${nameHtml(u.display_name||u.username,u.username)}</div><div class="last">@${esc(u.username)}</div></div>${ctOk?`<span class="ctplus${ctMap.has(u.id)?' in':''}" data-ctadd="${u.id}" role="button" aria-label="Контакт">${ctMap.has(u.id)?'✓':'+'}</span>`:''}<span class="go">Написать</span></button></li>`).join('')||'<li class="muted" style="padding:20px">Пользователи не найдены.</li>');
  } else if(ctOk){
    const rows=[...ctMap.keys()].map(id=>({id,n:ctName(id),p:ctProf[id]||{}})).filter(r=>!q||(r.n+' '+(r.p.username||'')).toLowerCase().includes(q)).sort((a,b)=>a.n.localeCompare(b.n,'ru'));
    html='<li class="sec">Контакты · '+rows.length+'</li>'+(rows.map(r=>{ const on=online.has(r.id); return `<li><button class="item${vipOf(r.p.username)?' owner-item'+pinkCls(vipOf(r.p.username)):''}" data-user="${r.id}">${avatar(r.n,on,r.p.avatar_url,vipOf(r.p.username),r.id)}<div class="meta"><div class="name">${nameHtml(r.n,r.p.username)}</div><div class="st ${on?'on':''}"><i></i>${on?'В сети':'Не в сети'}</div></div><span class="ctplus in" data-ctadd="${r.id}" role="button" aria-label="Изменить">✎</span></button></li>`; }).join('')||`<li class="muted" style="padding:20px">${q?'Среди контактов никого нет. Введи ещё символ, чтобы искать по всем пользователям.':'Контактов пока нет. Найди человека по @username и нажми «+».'}</li>`);
  } else {
    const seen=new Set(); const cs=chats.filter(c=>c.type==='direct'&&c.otherId&&!seen.has(c.otherId)&&seen.add(c.otherId)&&(!q||(c.title+' '+(c.otherUsername||'')).toLowerCase().includes(q)));
    html='<li class="sec">Контакты</li>'+(cs.map(c=>{ const on=online.has(c.otherId); return `<li><button class="item" data-user="${c.otherId}">${avatar(c.title,on,c.otherAvatar,vipOf(c.otherUsername),c.otherId)}<div class="meta"><div class="name">${nameHtml(c.title,c.otherUsername)}</div><div class="st ${on?'on':''}"><i></i>${on?'В сети':'Не в сети'}</div></div></button></li>`; }).join('')||'<li class="muted" style="padding:20px">Контактов пока нет.</li>');
  }
  $('contact-list').innerHTML=html;
}
document.addEventListener('click',e=>{ const a=e.target.closest?.('[data-ctadd],[data-ct]'); if(!a||!me) return; e.preventDefault(); e.stopPropagation(); openContactForm(a.dataset.ctadd||a.dataset.ct); },true);
async function openContactForm(uid){
  if(!ctOk) return toast('Нужен SQL v35 (контакты)');
  await ctFetchProfiles([uid]); if(!ctProf[uid]){ const c=chats.find(x=>x.otherId===uid); if(c) ctProf[uid]={id:uid,username:c.otherUsername,display_name:c.title,avatar_url:c.otherAvatar}; }
  const p=ctProf[uid]||{}, r=ctMap.get(uid), base=p.display_name||p.username||'', first=r?r.first_name||'':base, isNew=!r;
  document.getElementById('ctf')?.remove();
  const d=document.createElement('div'); d.id='ctf'; d.className='sted ctf';
  d.innerHTML=`<div class="sted-top"><button type="button" data-c="x" aria-label="Назад"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M15 5l-7 7 7 7"/></svg></button><b>${isNew?'Новый контакт':'Контакт'}</b><button type="button" class="sted-priv ctf-ok" data-c="ok">${isNew?'Создать':'Сохранить'}</button></div>
  <div class="ctf-b"><div class="ctf-card"><div class="ctf-h">${avatar(base,false,p.avatar_url||'')}<div><b>@${esc(p.username||'')}</b><small>${online.has(uid)?'в сети':'был(а) недавно'}</small></div></div><input id="ctf-f" maxlength="40" placeholder="Имя" value="${esc(first)}"><input id="ctf-l" maxlength="40" placeholder="Фамилия (необязательно)" value="${esc(r?.last_name||'')}"></div>
  <div class="ctf-card"><input id="ctf-n" maxlength="200" placeholder="Заметка" value="${esc(r?.note||'')}"></div><p class="muted tiny">Заметку и имя видите только вы. Истории контактов показываются в ленте сверху.</p>${isNew?'':'<button type="button" class="ctf-del" data-c="del">Удалить из контактов</button>'}</div>`;
  document.body.appendChild(d);
  d.onclick=async e=>{ const a=e.target.closest('[data-c]'); if(!a) return; const k=a.dataset.c;
    if(k==='x') return d.remove();
    if(k==='del'){ if(!confirm('Удалить из контактов?')) return; const {error}=await client.from('contacts').delete().eq('contact_id',uid); if(error) return toast(sqlErr(error)); await client.from('contact_names').delete().eq('target_id',uid).then(()=>{},()=>{}); }
    else{ const f=$('ctf-f').value.trim().slice(0,40), l=$('ctf-l').value.trim().slice(0,40), n=$('ctf-n').value.trim().slice(0,200); if(!f) return toast('Введите имя');
      const {error}=await client.from('contacts').upsert({owner_id:me.id,contact_id:uid,first_name:f,last_name:l||null,note:n||null},{onConflict:'owner_id,contact_id'}); if(error) return toast(sqlErr(error)+' (нужен SQL v35)');
      const full=(f+' '+l).trim(); if(full&&full!==base) await client.from('contact_names').upsert({owner_id:me.id,target_id:uid,name:full},{onConflict:'owner_id,target_id'}).then(()=>{},()=>{}); else await client.from('contact_names').delete().eq('target_id',uid).then(()=>{},()=>{}); }
    d.remove(); await loadNicks().catch(()=>{}); try{ await loadChats(); }catch(e2){} renderContacts(); renderStRow(); if(!$('card').hidden) renderCard(); toast(k==='del'?'Контакт удалён':'Контакт сохранён');
  };
}
{ const _rc=renderCard; renderCard=function(){ _rc(); try{ const c=currentChat(); if(!c||c.type==='group'||!c.otherId||!ctOk) return; const inC=ctMap.has(c.otherId);
  $('card-info').insertAdjacentHTML('beforeend',`<button type="button" class="irow ctbtn" data-ct="${c.otherId}"><svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="3.500"/><path d="M3.500 19c.6-3.500 3-5.500 6.500-5.500M17 9v6M14 12h6"/></svg><span>${inC?'Изменить контакт':'Добавить в контакты'}</span></button>`); }catch(e){} }; }

/* ======== 0.60.0: «Мой бюджет» — вкладка, виджет в чате по команде, отправка из бюджета ======== */
let budDirty=false; const BUD_CUR={KZT:'₸',RUB:'₽',EUR:'€',USD:'$',KGS:'сом'}, BUD_P=['неделя','месяц','3 месяца','год'], BUD_MN=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
const budRead=(k,d)=>{ try{ const v=localStorage.getItem(k); return v==null?d:JSON.parse(v); }catch(e){ return d; } };
const budFmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(Math.round(n)).replace(/[\u00a0\u202f]/g,' ');
function budCalc(p,nt){
  const txs=budRead('txs',null); if(!Array.isArray(txs)) return null;
  const now=new Date(), today=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1), y=now.getFullYear(), mo=now.getMonth();
  let st, lb; p=+p; if(!(p>=0&&p<=3)) p=1;
  if(p===0){ st=new Date(y,mo,now.getDate()-6); lb='7 дней'; } else if(p===1){ st=new Date(y,mo,1); lb=BUD_MN[mo]+' '+y; } else if(p===2){ st=new Date(y,mo-2,1); lb='3 месяца'; } else { st=new Date(y,0,1); lb=y+' год'; }
  let bal=0,inc=0,exp=0; const cat={};
  txs.forEach(t=>{ const d=new Date(t.d), a=+t.a||0; if(isNaN(d)||d>=today) return; bal+=t.i?a:-a; if(t.tr||d<st) return; if(t.i) inc+=a; else{ exp+=a; const k=(t.e||'')+'|'+(t.c||'Другое'); cat[k]=(cat[k]||0)+a; } });
  const top=Object.entries(cat).sort((a,b)=>b[1]-a[1]).slice(0,nt||3).map(([k,v])=>{ const [e,c]=k.split('|'); return [e,c,Math.round(v)]; });
  let code='KZT'; try{ code=localStorage.getItem('cur')||'KZT'; }catch(e){}
  return {v:1,p,lb,cur:BUD_CUR[code]||'₸',b:Math.round(bal),i:Math.round(inc),e:Math.round(exp),top};
}
function budCard(d){
  const n=x=>Number.isFinite(+x)?+x:0, b=n(d.b), i=n(d.i), e=n(d.e), tot=i+e||1;
  return `<div class="bw" data-bud="1"><div class="bw-h"><i class="bw-lg"></i><b>Мой бюджет</b><small>${esc(String(d.lb||'').slice(0,30))}</small></div><div class="bw-l">Баланс</div><div class="bw-b${b<0?' neg':''}">${b<0?'−':''}${budFmt(Math.abs(b))}<i>${esc(String(d.cur||'₸').slice(0,4))}</i></div><div class="bw-bar"><u style="width:${Math.round(i/tot*100)}%"></u></div><div class="bw-r"><div><small>Доходы</small><b class="bw-p">+${budFmt(i)}</b></div><div><small>Расходы</small><b class="bw-x">−${budFmt(e)}</b></div></div>${(Array.isArray(d.top)?d.top:[]).slice(0,3).map(t=>`<div class="bw-c"><span>${esc(String(t[0]||'').slice(0,4))} ${esc(String(t[1]||'').slice(0,18))}</span><b>${budFmt(n(t[2]))}</b></div>`).join('')}<div class="bw-f">Открыть «Мой бюджет» ›</div></div>`;
}
function budHtml(m){ let d; try{ d=JSON.parse(String(m.content).slice(7)); }catch(e){ return '<div class="bw">Мой бюджет</div>'; } return budCard(d&&typeof d==='object'?d:{}); }
function openBudget(){ const p=$('budpage'); if(!p||!p.hidden) return; const fr=$('bud-fr'); if(!fr.getAttribute('src')) fr.src='budget.html?embed=1'; else if(budDirty){ try{ fr.contentWindow.location.reload(); }catch(e){ fr.src=fr.src; } } budDirty=false; $('menu').hidden=true; openPage(p); }
$('bud-back').onclick=()=>closePage();
$('m-bud').onclick=()=>openBudget();
document.addEventListener('click',e=>{ if(e.target.closest('[data-bud]')&&!e.target.closest('#bpv')) openBudget(); });
async function budSend(cid,content){
  const row={conversation_id:cid,sender_id:me.id,content,message_type:'text'}; stampRow(row,cid);
  const {data,error}=await client.from('messages').insert(row).select().single(); if(error){ toast('Не отправлено: '+error.message); return false; }
  if(current&&current.id===cid&&!msgMap.has(data.id)) appendMessage(data); loadChats().catch(()=>{}); return true;
}
function budCmd(c){
  const m=c.match(/^\/(бюджет|budget|bud)(?:\s+(\S+))?$/i); if(!m) return false;
  const map={неделя:0,week:0,'7':0,месяц:1,month:1,'3м':2,'3':2,'3мес':2,год:3,year:3}; const p=m[2]!=null?map[m[2].toLowerCase()]:1;
  const tx=$('text'); tx.value=''; tx.style.height=''; try{ saveDraft(); }catch(e){} syncBtns();
  budPreview(current.id,p==null?1:p); return true;
}
function budPreview(cid,p){
  document.getElementById('bpv')?.remove(); const d=budCalc(p);
  if(!d) return toast('Откройте «Мой бюджет» и добавьте операции, затем повторите команду');
  const o=document.createElement('div'); o.id='bpv'; o.className='bpv'; let cur=p;
  const draw=()=>{ const dd=budCalc(cur); o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Виджет «Мой бюджет»</div><div class="bpv-chips">${BUD_P.map((n,i)=>`<button type="button" data-p="${i}" class="${i===cur?'on':''}">${n}</button>`).join('')}</div><div class="bpv-w">${budCard(dd)}</div><p class="muted tiny">Собеседник увидит баланс и суммы за период. Операции и заметки не отправляются.</p><div class="bpv-a"><button type="button" data-a="x">Отмена</button><button type="button" data-a="go" class="go">Отправить</button></div></div>`; };
  draw(); document.body.appendChild(o);
  o.onclick=async e=>{ const pb=e.target.closest('[data-p]'); if(pb){ cur=+pb.dataset.p; return draw(); } const a=e.target.closest('[data-a]')?.dataset.a; if(e.target===o||a==='x') return o.remove(); if(a==='go'){ const ok=await budSend(cid,'[[bud]]'+JSON.stringify(budCalc(cur))); if(ok) o.remove(); } };
}
function budPickChat(cb){
  document.getElementById('bpk')?.remove(); const o=document.createElement('div'); o.id='bpk'; o.className='bpv';
  o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Отправить в чат</div><div class="bpk-l">${chats.map(c=>`<button type="button" data-c="${esc(c.id)}">${avatar(c.title,false,c.otherAvatar||'')}<span>${esc(c.title)}</span></button>`).join('')||'<p class="muted" style="padding:14px">Чатов пока нет</p>'}</div><div class="bpv-a"><button type="button" data-a="x">Отмена</button></div></div>`;
  document.body.appendChild(o); o.onclick=e=>{ const b=e.target.closest('[data-c]'); if(b){ const c=chats.find(x=>x.id===b.dataset.c); o.remove(); if(c) cb(c); return; } if(e.target===o||e.target.closest('[data-a]')) o.remove(); };
}
window.addEventListener('message',e=>{
  if(e.origin!==location.origin) return; const d=e.data; if(!d||d.kotak!=='bud-share'||!me) return;
  budPickChat(async c=>{ const content=d.kind==='widget'?(budCalc(d.p)?'[[bud]]'+JSON.stringify(budCalc(d.p)):null):String(d.text||'').slice(0,4000); if(!content) return toast('В «Мой бюджет» пока нет операций'); if(await budSend(c.id,content)) toast('Отправлено в чат «'+c.title+'»'); });
});

/* ======== 0.61.0: долги и счета в чате (/долг, /занял, /разделить) + шифрованная синхронизация бюджета ======== */
const dbtNum=t=>{ if(t==null) return NaN; t=String(t).toLowerCase().replace(',','.'); const m=t.match(/^(\d+(?:\.\d+)?)(к|k|тыс)?$/); return m?Math.round(parseFloat(m[1])*(m[2]?1000:1)*100)/100:NaN; };
const dbtYmd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dbtDue=days=>{ const t=new Date(); return dbtYmd(new Date(t.getFullYear(),t.getMonth(),t.getDate()+days)); };
const dbtCur=()=>{ let c='KZT'; try{ c=localStorage.getItem('cur')||'KZT'; }catch(e){} return BUD_CUR[c]||'₸'; };
const dbtOkSet=()=>{ try{ return new Set(JSON.parse(localStorage.getItem('kotak_dbtok')||'[]')); }catch(e){ return new Set(); } };
function budAddDebt(t,who,a,due,note){
  const arr=budRead('debts',[]); const list=Array.isArray(arr)?arr:[];
  list.push({id:'d'+Date.now()+Math.floor(Math.random()*1000),who:String(who||'Контакт').slice(0,40),a:Math.round(a*100)/100,due:due||dbtDue(30),notify:true,lead:1,created:Date.now(),rem:'',t:t==='lent'?'lent':'owe',bal:false});
  try{ localStorage.setItem('debts',JSON.stringify(list)); budDirty=true; budSched(); return true; }catch(e){ toast('Не удалось записать в бюджет'); return false; }
}
function dbtCmd(c){
  const m=c.match(/^\/(долг|занял|debt|owe|разделить|split)(?:\s+(.*))?$/i); if(!m) return false;
  const w=m[1].toLowerCase(), k=(w==='занял'||w==='owe')?'owe':(w==='разделить'||w==='split')?'split':'lent', parts=(m[2]||'').trim().split(/\s+/).filter(Boolean);
  const a=dbtNum(parts[0]); let people=2, rest=parts.slice(1);
  if(k==='split'&&rest.length&&/^\d{1,2}$/.test(rest[0])){ people=Math.max(2,Math.min(50,+rest[0])); rest=rest.slice(1); }
  const tx=$('text'); tx.value=''; tx.style.height=''; try{ saveDraft(); }catch(e){} syncBtns();
  dbtSheet(current.id,{k,a:isNaN(a)?'':a,people,n:rest.join(' ')}); return true;
}
function dbtSheet(cid,st){
  document.getElementById('dbs')?.remove(); const c=chats.find(x=>x.id===cid), direct=c&&c.type!=='group', cur=dbtCur(); st=Object.assign({k:'lent',a:'',people:2,n:'',days:30,rec:true},st);
  if(!direct&&st.k!=='split') st.k='split';
  const o=document.createElement('div'); o.id='dbs'; o.className='bpv';
  const draw=()=>{ const a=dbtNum(st.a)||parseFloat(st.a)||0, share=st.k==='split'&&st.people>0?Math.round(a/st.people*100)/100:0;
    o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Долг и счета · «Мой бюджет»</div><div class="bpv-chips">${direct?`<button type="button" data-k="lent" class="${st.k==='lent'?'on':''}">Мне должны</button><button type="button" data-k="owe" class="${st.k==='owe'?'on':''}">Я должен</button>`:''}<button type="button" data-k="split" class="${st.k==='split'?'on':''}">Разделить счёт</button></div>
    <input class="dbi" id="dbs-a" inputmode="decimal" placeholder="Сумма, ${cur}" value="${esc(String(st.a))}">
    ${st.k==='split'?`<div class="dbi-r"><span>Человек (с тобой)</span><div class="dbi-n"><button type="button" data-pp="-1">−</button><b>${st.people}</b><button type="button" data-pp="1">+</button></div></div><div class="dbs-share">${a?`С каждого: <b>${budFmt(share)} ${cur}</b>`:'Введи сумму счёта'}</div>`:`<div class="bpv-chips">${[7,14,30,90].map(d=>`<button type="button" data-d="${d}" class="${st.days===d?'on':''}">${d===7?'Неделя':d===14?'2 недели':d===30?'Месяц':'3 месяца'}</button>`).join('')}</div>`}
    <input class="dbi" id="dbs-n" maxlength="60" placeholder="За что (необязательно)" value="${esc(st.n)}">
    <label class="dbs-ck"><input type="checkbox" id="dbs-r" ${st.rec?'checked':''}><span>Записать в мой бюджет${direct?'':' (только в личных чатах)'}</span></label>
    <div class="bpv-a"><button type="button" data-a="x">Отмена</button><button type="button" data-a="go" class="go">Отправить</button></div></div>`;
    const ai=o.querySelector('#dbs-a'); ai.oninput=()=>{ st.a=ai.value; const a2=dbtNum(ai.value)||parseFloat(ai.value)||0; const sh=o.querySelector('.dbs-share'); if(sh) sh.innerHTML=a2?`С каждого: <b>${budFmt(Math.round(a2/st.people*100)/100)} ${cur}</b>`:'Введи сумму счёта'; };
    o.querySelector('#dbs-n').oninput=e=>{ st.n=e.target.value; }; o.querySelector('#dbs-r').onchange=e=>{ st.rec=e.target.checked; }; };
  draw(); document.body.appendChild(o);
  o.onclick=async e=>{
    const kb=e.target.closest('[data-k]'); if(kb){ st.k=kb.dataset.k; return draw(); } const db=e.target.closest('[data-d]'); if(db){ st.days=+db.dataset.d; return draw(); }
    const pp=e.target.closest('[data-pp]'); if(pp){ st.people=Math.max(2,Math.min(50,st.people+(+pp.dataset.pp))); return draw(); }
    const a=e.target.closest('[data-a]')?.dataset.a; if(e.target===o||a==='x') return o.remove();
    if(a==='go'){ const amt=dbtNum(st.a)||parseFloat(String(st.a).replace(',','.')); if(!(amt>0)) return toast('Введите сумму'); const note=String(st.n||'').trim().slice(0,60), due=dbtDue(st.days||30);
      const d={v:1,k:st.k,a:Math.round(amt*100)/100,n:note,cur:dbtCur(),who:me.display_name||me.username||''}; if(st.k==='split'){ d.pe=st.people; } else d.due=due;
      if(!(await budSend(cid,'[[debt]]'+JSON.stringify(d)))) return; o.remove();
      if(st.rec&&direct){ const who=c.title, share=Math.round(amt/(st.k==='split'?st.people:1)*100)/100; if(st.k==='split') budAddDebt('lent',who,share,dbtDue(30)); else budAddDebt(st.k,who,amt,due); toast('Записано в «Мой бюджет»'); } } };
}
function debtHtml(m){
  let d; try{ d=JSON.parse(String(m.content).slice(8)); }catch(e){ return '<div class="bw">Долг</div>'; } if(!d||typeof d!=='object') d={};
  const mine=m.sender_id===me?.id, n=x=>Number.isFinite(+x)?+x:0, a=n(d.a), cur=esc(String(d.cur||'₸').slice(0,4)), k=d.k==='owe'?'owe':d.k==='split'?'split':'lent', pe=Math.max(2,n(d.pe)||2);
  const c=chats.find(x=>x.id===m.conversation_id), other=esc(c?.title||'контакт'), me_=esc(String(d.who||'').slice(0,30)||'контакт');
  const amount=k==='split'?Math.round(a/pe*100)/100:a;
  let title,line,col;
  if(k==='split'){ title='Счёт поделён'; line=mine?`Счёт ${budFmt(a)} ${cur} на ${pe} чел. · с каждого`:`${me_} делит счёт ${budFmt(a)} ${cur} на ${pe} чел. · с вас`; col=mine?'p':'x'; }
  else if((k==='lent')===mine){ title=mine?'Вам должны':'Вы должны'; line=mine?`${other} · вам вернуть`:`${me_} · нужно вернуть`; col=mine?'p':'x'; }
  else{ title=mine?'Вы должны':'Вам должны'; line=mine?`${other} · нужно вернуть`:`${me_} · вам вернуть`; col=mine?'x':'p'; }
  const ok=dbtOkSet().has(m.id), due=d.due&&/^\d{4}-\d\d-\d\d$/.test(d.due)?d.due.split('-').reverse().join('.'):'';
  const foot=mine?`<button type="button" class="bw-btn" data-dremind="${esc(m.id)}">Напомнить</button>`:(ok?'<div class="bw-f">✓ Записано в «Мой бюджет»</div>':`<button type="button" class="bw-btn" data-drec="${esc(m.id)}">Записать и напомнить</button>`)+(due?'<div class="bw-f">🔔 Напомним обоим за день до срока</div>':'');
  return `<div class="bw bw-d"><div class="bw-h"><i class="bw-lg"></i><b>Мой бюджет</b><small>${esc(title)}</small></div><div class="bw-l">${esc(line)}</div><div class="bw-b${col==='x'?' neg':''}">${budFmt(amount)}<i>${cur}</i></div>${d.n?`<div class="bw-c"><span>${esc(String(d.n).slice(0,60))}</span></div>`:''}${due?`<div class="bw-c"><span>Срок</span><b>${due}</b></div>`:''}${foot}</div>`;
}
document.addEventListener('click',e=>{
  const r=e.target.closest('[data-drec]'), rm=e.target.closest('[data-dremind]'); if(!r&&!rm) return; e.stopPropagation(); e.preventDefault();
  const id=(r||rm).dataset.drec||(r||rm).dataset.dremind, m=msgMap.get(id); if(!m) return; let d; try{ d=JSON.parse(String(m.content).slice(8)); }catch(x){ return; }
  const c=chats.find(x=>x.id===m.conversation_id), name=c?.title||d.who||'Контакт';
  if(rm){ budSend(m.conversation_id,'🔔 Напоминание о долге: '+budFmt(d.k==='split'?d.a/(d.pe||2):d.a)+' '+(d.cur||'₸')+(d.n?' · '+d.n:'')+(d.due?', срок '+d.due.split('-').reverse().join('.'):'')).then(ok=>ok&&toast('Напоминание отправлено')); return; }
  const a=d.k==='split'?d.a/Math.max(2,d.pe||2):d.a; const t=d.k==='owe'?'lent':'owe'; if(budAddDebt(t,name,a,d.due||dbtDue(30))){ const s=dbtOkSet(); s.add(id); try{ localStorage.setItem('kotak_dbtok',JSON.stringify([...s].slice(-200))); }catch(x){} toast('Записано в «Мой бюджет»'); r.outerHTML='<div class="bw-f">✓ Записано в «Мой бюджет»</div>'; }
},true);
/* ---- шифрованная синхронизация бюджета ---- */
/* ---- 0.64.0 ---- */
function budSched(){ const fr=$('bud-fr'); if(!fr) return; if(!fr.getAttribute('src')) fr.src='budget.html?embed=1'; else { try{ fr.contentWindow.location.reload(); }catch(e){ fr.src=fr.src; } } budDirty=false; }
const BS_KEYS=['txs','cc','debts','accs','friends','subs','shops','salh','salcfg','recs','plans','loans','limits','items','fx','cuts','car','carrem','name','cur'];
const bsGet=()=>{ const o={}; BS_KEYS.forEach(k=>{ const v=localStorage.getItem(k); if(v!=null) o[k]=v; }); return JSON.stringify(o); };
const bsHash=s=>{ let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return h>>>0; };
const b64e=b=>{ let s=''; new Uint8Array(b).forEach(x=>s+=String.fromCharCode(x)); return btoa(s); };
const b64d=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
const bsState=()=>{ try{ const s=JSON.parse(localStorage.getItem('kotak_bs')||'null'); return s&&s.on?s:null; }catch(e){ return null; } };
const bsSave=s=>localStorage.setItem('kotak_bs',JSON.stringify(s));
async function bsDerive(pass,salt){ const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']); return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},true,['encrypt','decrypt']); }
const bsImport=raw=>crypto.subtle.importKey('raw',b64d(raw),'AES-GCM',false,['encrypt','decrypt']);
async function bsEnc(key,text){ const iv=crypto.getRandomValues(new Uint8Array(12)); const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(text)); return {iv:b64e(iv),data:b64e(ct)}; }
const bsDec=async(key,iv,data)=>new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64d(iv)},key,b64d(data)));
function bsApply(js){ setTimeout(()=>budSched(),300); const o=JSON.parse(js); BS_KEYS.forEach(k=>{ if(o[k]!=null) localStorage.setItem(k,o[k]); else localStorage.removeItem(k); }); budDirty=true; }
async function bsPush(st,key,local,expect){
  const e=await bsEnc(key,local), rev=expect+1, row={user_id:me.id,salt:st.salt,iv:e.iv,data:e.data,rev,updated_at:new Date().toISOString()};
  let r; if(expect===0) r=await client.from('budget_sync').insert(row).select('rev'); else r=await client.from('budget_sync').update(row).eq('user_id',me.id).eq('rev',expect).select('rev');
  if(r.error) throw r.error; if(!r.data||!r.data.length) return false;
  st.rev=rev; st.hash=bsHash(local); bsSave(st); return true;
}
async function bsSync(manual){
  const st=bsState(); if(!st||!me||!client||!crypto?.subtle) return 'off'; const key=await bsImport(st.key), local=bsGet(), lh=bsHash(local);
  const {data:row,error}=await client.from('budget_sync').select('*').maybeSingle(); if(error) throw error;
  if(!row){ return (await bsPush(st,key,local,0))?'push':'conflict'; }
  const chL=lh!==st.hash, chR=row.rev!==st.rev;
  if(!chL&&!chR) return 'same';
  if(chL&&!chR){ return (await bsPush(st,key,local,row.rev))?'push':'conflict'; }
  const pull=async()=>{ const txt=await bsDec(key,row.iv,row.data); bsApply(txt); st.rev=row.rev; st.hash=bsHash(bsGet()); bsSave(st); return 'pull'; };
  if(!chL&&chR) return pull();
  if(!manual) return 'conflict';
  if(confirm('Данные бюджета изменены и здесь, и в облаке.\nОК — взять облачные (локальные заменятся)\nОтмена — оставить с этого устройства')) return pull();
  st.rev=row.rev; bsSave(st); return (await bsPush(st,key,local,row.rev))?'push':'conflict';
}
async function bsEnable(pass){
  if(!crypto?.subtle) throw new Error('Браузер не поддерживает шифрование'); const {data:row,error}=await client.from('budget_sync').select('*').maybeSingle(); if(error) throw error;
  const local=bsGet();
  if(row){ const salt=b64d(row.salt), key=await bsDerive(pass,salt); let txt; try{ txt=await bsDec(key,row.iv,row.data); }catch(e){ throw new Error('Неверная фраза'); }
    if(Object.keys(JSON.parse(local)).length&&bsHash(local)!==bsHash(txt)&&!confirm('В облаке уже есть бюджет. Загрузить его? Данные на этом устройстве будут заменены.')) throw new Error('Отменено');
    bsApply(txt); const raw=b64e(await crypto.subtle.exportKey('raw',key)); bsSave({on:1,key:raw,salt:row.salt,rev:row.rev,hash:bsHash(bsGet())}); return 'pull'; }
  const salt=crypto.getRandomValues(new Uint8Array(16)), key=await bsDerive(pass,salt), st={on:1,key:b64e(await crypto.subtle.exportKey('raw',key)),salt:b64e(salt),rev:0,hash:0};
  if(!(await bsPush(st,key,local,0))) throw new Error('Не удалось записать в облако'); return 'push';
}
function bsSheet(){
  document.getElementById('bss')?.remove(); const o=document.createElement('div'); o.id='bss'; o.className='bpv'; const st=bsState();
  const msg=t=>{ const m=o.querySelector('.bss-m'); if(m) m.textContent=t; };
  o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Синхронизация «Мой бюджет»</div><p class="muted tiny" style="text-align:center">Данные шифруются на устройстве фразой, которую знаешь только ты. В облаке лежит только шифртекст. Забыл фразу — облачную копию не восстановить.</p>
  ${st?`<div class="bss-s">Включена · версия в облаке ${st.rev}</div><div class="bss-m"></div><div class="bpv-a"><button type="button" data-a="now" class="go">Синхронизировать</button></div><div class="bpv-a"><button type="button" data-a="off">Отключить на этом устройстве</button><button type="button" data-a="del">Удалить облачную копию</button></div>`
  :`<input class="dbi" id="bss-p" type="password" placeholder="Фраза шифрования (от 6 символов)" autocomplete="new-password"><input class="dbi" id="bss-p2" type="password" placeholder="Повтори фразу (при первом включении)" autocomplete="new-password"><div class="bss-m"></div><div class="bpv-a"><button type="button" data-a="on" class="go">Включить</button></div>`}
  <div class="bpv-a"><button type="button" data-a="x">Закрыть</button></div></div>`;
  document.body.appendChild(o);
  o.onclick=async e=>{ const a=e.target.closest('[data-a]')?.dataset.a; if(e.target===o||a==='x') return o.remove(); if(!a) return;
    try{
      if(a==='on'){ const p=o.querySelector('#bss-p').value, p2=o.querySelector('#bss-p2').value; if(p.length<6) return msg('Фраза слишком короткая'); const {data:ex}=await client.from('budget_sync').select('rev').maybeSingle(); if(!ex&&p!==p2) return msg('Фразы не совпадают'); msg('Шифрую и синхронизирую…'); const r=await bsEnable(p); toast(r==='pull'?'Бюджет загружен из облака':'Бюджет отправлен в облако'); o.remove(); bsSheet(); }
      else if(a==='now'){ msg('Синхронизирую…'); const r=await bsSync(true); toast({same:'Всё уже синхронно',push:'Отправлено в облако',pull:'Загружено из облака',conflict:'Конфликт, повтори'}[r]||'Готово'); o.remove(); bsSheet(); }
      else if(a==='off'){ if(!confirm('Отключить синхронизацию на этом устройстве? Данные останутся.')) return; localStorage.removeItem('kotak_bs'); o.remove(); bsSheet(); }
      else if(a==='del'){ if(!confirm('Удалить зашифрованную копию из облака? Данные на устройствах останутся.')) return; const {error}=await client.from('budget_sync').delete().eq('user_id',me.id); if(error) throw error; localStorage.removeItem('kotak_bs'); toast('Облачная копия удалена'); o.remove(); bsSheet(); }
    }catch(err){ msg('Ошибка: '+(err.message||err)+(/budget_sync|relation|permission/.test(err.message||'')?' (выполни SQL v36)':'')); }
  };
}
{ const _ln2=loadNicks; loadNicks=async function(){ await _ln2(); bsSync(false).catch(()=>{}); }; }
{ const bp=$('budpage'); if(bp) new MutationObserver(()=>{ if(bp.hidden) bsSync(false).catch(()=>{}); }).observe(bp,{attributes:true,attributeFilter:['hidden']}); }
document.addEventListener('visibilitychange',()=>{ if(document.hidden) bsSync(false).catch(()=>{}); });

/* ======== 0.62.0: друзья «Мой бюджет» онлайн + уведомления бюджета через SPHERA ======== */
let bfTab='f', bfOut=new Set(), bfIn=[], bfInit=false, bfHash=0, bfT=0;
const bfScope=()=>{ try{ return Object.assign({bal:1,flow:1,cats:1},JSON.parse(localStorage.getItem('kotak_bfs')||'{}')); }catch(e){ return {bal:1,flow:1,cats:1}; } };
function bfPayload(){ const d=budCalc(1,5); if(!d) return null; const s=bfScope(), o={v:1,lb:d.lb,cur:d.cur}; if(s.bal) o.b=d.b; if(s.flow){ o.i=d.i; o.e=d.e; } if(s.cats) o.top=d.top; return o; }
async function bfPush(force){
  if(!me||!client||!bfOut.size) return; const pl=bfPayload(); if(!pl) return; const h=bsHash(JSON.stringify(pl)); if(!force&&h===bfHash) return;
  const {error}=await client.from('budget_share').update({payload:pl,updated_at:new Date().toISOString()}).eq('owner_id',me.id); if(!error) bfHash=h;
}
async function bfLoad(){
  if(!me||!client) return; const [o,i]=await Promise.all([client.from('budget_share').select('viewer_id').eq('owner_id',me.id),client.from('budget_share').select('owner_id,payload,updated_at').eq('viewer_id',me.id)]);
  if(o.error||i.error) return false; bfOut=new Set((o.data||[]).map(r=>r.viewer_id)); bfIn=i.data||[]; await ctFetchProfiles(bfIn.map(r=>r.owner_id).concat([...bfOut])); return true;
}
function bfStart(){
  if(bfInit||!me||!client) return; bfInit=true;
  bfLoad().then(()=>{ bfPush(true); if(document.getElementById('bfs')) bfDraw(); }).catch(()=>{});
  try{ client.channel('bf-'+me.id).on('postgres_changes',{event:'*',schema:'public',table:'budget_share',filter:'viewer_id=eq.'+me.id},p=>{ if(p.eventType==='INSERT'){ ctFetchProfiles([p.new.owner_id]).then(()=>toast((ctName(p.new.owner_id))+' открыл(а) тебе свой бюджет')); } bfLoad().then(()=>{ if(document.getElementById('bfs')) bfDraw(); }); }).subscribe(); }catch(e){}
  clearInterval(bfT); bfT=setInterval(()=>{ const bp=$('budpage'); if(bp&&!bp.hidden) bfPush(false).catch(()=>{}); },40000);
}
{ const _ln3=loadNicks; loadNicks=async function(){ await _ln3(); bfStart(); }; }
{ const bp=$('budpage'); if(bp) new MutationObserver(()=>{ if(bp.hidden) bfPush(false).catch(()=>{}); }).observe(bp,{attributes:true,attributeFilter:['hidden']}); }
document.addEventListener('visibilitychange',()=>{ if(document.hidden) bfPush(false).catch(()=>{}); });
const bfAgo=t=>{ const m=Math.floor((Date.now()-new Date(t))/6e4); return m<1?'только что':m<60?m+' мин назад':m<1440?Math.floor(m/60)+' ч назад':Math.floor(m/1440)+' дн назад'; };
function bfCard(r){
  const d=r.payload||{}, n=x=>Number.isFinite(+x)?+x:0, cur=esc(String(d.cur||'₸').slice(0,4)), nm=ctName(r.owner_id), p=ctProf[r.owner_id]||{}, has=k=>d[k]!=null;
  return `<div class="bw bf-c"><div class="bf-h">${avatar(nm,false,p.avatar_url||'')}<div><b>${esc(nm)}</b><small>${esc(String(d.lb||''))} · ${bfAgo(r.updated_at)}</small></div></div>
  ${has('b')?`<div class="bw-l">Баланс</div><div class="bw-b${n(d.b)<0?' neg':''}">${n(d.b)<0?'−':''}${budFmt(Math.abs(n(d.b)))}<i>${cur}</i></div>`:''}
  ${has('i')?`<div class="bw-r"><div><small>Доходы</small><b class="bw-p">+${budFmt(n(d.i))}</b></div><div><small>Расходы</small><b class="bw-x">−${budFmt(n(d.e))}</b></div></div>`:''}
  ${(Array.isArray(d.top)?d.top:[]).slice(0,5).map(t=>`<div class="bw-c"><span>${esc(String(t[0]||'').slice(0,4))} ${esc(String(t[1]||'').slice(0,18))}</span><b>${budFmt(n(t[2]))}</b></div>`).join('')}
  ${!has('b')&&!has('i')&&!has('top')?'<div class="bw-l">Друг пока ничего не показывает</div>':''}</div>`;
}
function bfCands(){ const ids=ctOk?[...ctMap.keys()]:chats.filter(c=>c.type==='direct'&&c.otherId).map(c=>c.otherId); return [...new Set(ids)].filter(x=>x!==me.id); }
function bfDraw(){
  const o=document.getElementById('bfs'); if(!o) return; const sc=bfScope();
  const body=bfTab==='f'
    ? (bfIn.length?bfIn.slice().sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at)).map(bfCard).join(''):'<p class="muted" style="padding:16px;text-align:center">Пока никто не открыл тебе свой бюджет. Попроси друга включить доступ: «Мой бюджет» → Друзья → Мой доступ.</p>')
    : `<p class="muted tiny">Что видят друзья, которым ты открыл доступ. Операции и заметки не передаются, только итоги за текущий месяц. Данные хранятся в облаке в открытом виде и видны только выбранным друзьям (в отличие от шифрованной синхронизации).</p>
       <div class="bf-sc">${[['bal','Баланс'],['flow','Доходы и расходы'],['cats','Топ категорий']].map(([k,t])=>`<label><input type="checkbox" data-sc="${k}" ${sc[k]?'checked':''}><span>${t}</span></label>`).join('')}</div>
       <div class="bpk-l">${bfCands().map(id=>`<label class="bf-r">${avatar(ctName(id),false,(ctProf[id]||{}).avatar_url||'')}<span>${esc(ctName(id))}</span><input type="checkbox" data-v="${esc(id)}" ${bfOut.has(id)?'checked':''}></label>`).join('')||'<p class="muted" style="padding:14px">Добавь людей в контакты, чтобы открыть им бюджет.</p>'}</div>`;
  o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Друзья «Мой бюджет»</div><div class="bpv-chips"><button type="button" data-t="f" class="${bfTab==='f'?'on':''}">Бюджеты друзей${bfIn.length?' · '+bfIn.length:''}</button><button type="button" data-t="m" class="${bfTab==='m'?'on':''}">Мой доступ${bfOut.size?' · '+bfOut.size:''}</button></div><div class="bf-b">${body}</div><div class="bpv-a"><button type="button" data-a="x">Закрыть</button></div></div>`;
}
async function bfSheet(){
  document.getElementById('bfs')?.remove(); const o=document.createElement('div'); o.id='bfs'; o.className='bpv'; document.body.appendChild(o); bfTab='f'; bfDraw();
  const ok=await bfLoad(); if(ok===false){ o.querySelector('.bf-b').innerHTML='<p class="muted" style="padding:16px;text-align:center">Нужен SQL v37 в Supabase</p>'; } else bfDraw();
  o.onclick=e=>{ const t=e.target.closest('[data-t]'); if(t){ bfTab=t.dataset.t; return bfDraw(); } if(e.target===o||e.target.closest('[data-a="x"]')) o.remove(); };
  o.onchange=async e=>{ const sc=e.target.dataset.sc, v=e.target.dataset.v;
    if(sc){ const s=bfScope(); s[sc]=e.target.checked?1:0; localStorage.setItem('kotak_bfs',JSON.stringify(s)); bfPush(true).catch(()=>{}); return; }
    if(!v) return; e.target.disabled=true;
    try{
      if(e.target.checked){ const pl=bfPayload(); if(!pl){ e.target.checked=false; return toast('Сначала добавь операции в «Мой бюджет»'); }
        const {error}=await client.from('budget_share').upsert({owner_id:me.id,viewer_id:v,payload:pl,updated_at:new Date().toISOString()},{onConflict:'owner_id,viewer_id'}); if(error) throw error; bfOut.add(v); bfHash=bsHash(JSON.stringify(pl));
        const c=chats.find(x=>x.type==='direct'&&x.otherId===v); if(c) budSend(c.id,'🔓 Я открыл(а) тебе доступ к своему бюджету. Смотри: «Мой бюджет» → Друзья.').catch(()=>{}); toast('Доступ открыт'); }
      else{ const {error}=await client.from('budget_share').delete().eq('owner_id',me.id).eq('viewer_id',v); if(error) throw error; bfOut.delete(v); toast('Доступ закрыт'); }
      bfDraw();
    }catch(err){ e.target.checked=!e.target.checked; toast('Ошибка: '+(err.message||err)+(/budget_share|relation|permission/.test(err.message||'')?' (выполни SQL v37)':'')); }
    e.target.disabled=false; };
}
$('bud-fb').onclick=()=>bfSheet();
/* уведомления бюджета: тап по уведомлению открывает «Мой бюджет» */
try{ const LN=window.Capacitor?.Plugins?.LocalNotifications; if(LN&&LN.addListener) LN.addListener('localNotificationActionPerformed',()=>{ try{ openBudget(); }catch(e){} }); }catch(e){}

/* ===== 0.64.0: совместные планы с напоминанием обоим ===== */
const PLN_OK='kotak_plnok', plnOkSet=()=>{ try{ return new Set(JSON.parse(localStorage.getItem(PLN_OK)||'[]')); }catch(e){ return new Set(); } };
function budAddPlan(d){
  const arr=budRead('plans',[]); const list=Array.isArray(arr)?arr:[];
  const key=String(d.k||''); if(key&&list.some(p=>p.src===key)) return true;
  list.push({id:'p'+Date.now()+Math.floor(Math.random()*1000),t:d.t==='sp'?'sp':'ev',n:String(d.n||'План').slice(0,40),e:String(d.e||'🎉').slice(0,8),h:42,a:Math.max(0,+d.a||0),sv:0,d:d.d,tm:d.tm||'',pl:String(d.pl||'').slice(0,60),notify:true,lead:Math.max(0,Math.min(20160,+d.lead||1440)),ac:'cash',done:false,fired:false,src:key});
  try{ localStorage.setItem('plans',JSON.stringify(list)); budDirty=true; budSched(); return true; }catch(e){ toast('Не удалось записать в бюджет'); return false; }
}
function plnCmd(c){
  const m=c.match(/^\/(план|plan|встреча)(?:\s+(.*))?$/i); if(!m) return false;
  const tx=$('text'); tx.value=''; tx.style.height=''; try{ saveDraft(); }catch(e){} syncBtns();
  plnSheet(current.id,{n:(m[2]||'').trim()}); return true;
}
function plnSheet(cid,st){
  document.getElementById('pls')?.remove(); const cur=dbtCur(); st=Object.assign({t:'ev',n:'',d:dbtDue(1),tm:'19:00',a:'',pl:'',lead:1440,rec:true},st);
  const o=document.createElement('div'); o.id='pls'; o.className='bpv';
  const LD=[[60,'За 1 час'],[180,'За 3 часа'],[1440,'За день'],[4320,'За 3 дня']];
  o.innerHTML=`<div class="bpv-c"><div class="bpv-t">Совместный план · напомним всем</div><div class="bpv-chips"><button type="button" data-t="ev" class="${st.t==='ev'?'on':''}">Мероприятие</button><button type="button" data-t="sp" class="${st.t==='sp'?'on':''}">Общий платёж</button></div>
  <input class="dbi" id="pl-n" maxlength="40" placeholder="Что планируем" value="${esc(st.n)}">
  <div class="dbi-r"><input class="dbi" id="pl-d" type="date" value="${st.d}"><input class="dbi" id="pl-tm" type="time" value="${st.tm}"></div>
  <input class="dbi" id="pl-a" inputmode="decimal" placeholder="Сумма, ${cur} (необязательно)">
  <input class="dbi" id="pl-p" maxlength="60" placeholder="Место (необязательно)">
  <div class="bpv-chips" id="pl-l">${LD.map(x=>`<button type="button" data-l="${x[0]}" class="${st.lead===x[0]?'on':''}">${x[1]}</button>`).join('')}</div>
  <label class="dbs-ck"><input type="checkbox" id="pl-r" checked><span>Добавить в мои планы с напоминанием</span></label>
  <div class="bpv-a"><button type="button" data-a="x">Отмена</button><button type="button" data-a="go" class="go">Отправить</button></div></div>`;
  document.body.appendChild(o);
  o.onclick=async e=>{
    const tb=e.target.closest('[data-t]'); if(tb){ st.t=tb.dataset.t; o.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b===tb)); return; }
    const lb=e.target.closest('[data-l]'); if(lb){ st.lead=+lb.dataset.l; o.querySelectorAll('[data-l]').forEach(b=>b.classList.toggle('on',b===lb)); return; }
    const a=e.target.closest('[data-a]')?.dataset.a; if(e.target===o||a==='x') return o.remove();
    if(a==='go'){ const n=o.querySelector('#pl-n').value.trim(), dd=o.querySelector('#pl-d').value; if(!n) return toast('Введите название'); if(!dd) return toast('Укажите дату');
      const amt=dbtNum(o.querySelector('#pl-a').value)||parseFloat(String(o.querySelector('#pl-a').value).replace(',','.'))||0;
      const d={v:1,t:st.t,n:n.slice(0,40),d:dd,tm:o.querySelector('#pl-tm').value||'',a:amt>0?Math.round(amt*100)/100:0,pl:o.querySelector('#pl-p').value.trim().slice(0,60),lead:st.lead,cur:cur,who:me.display_name||me.username||'',k:'k'+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36)};
      const rec=o.querySelector('#pl-r').checked;
      if(!(await budSend(cid,'[[plan]]'+JSON.stringify(d)))) return; o.remove();
      if(rec&&budAddPlan(d)){ const s=plnOkSet(); s.add(d.k); try{ localStorage.setItem(PLN_OK,JSON.stringify([...s].slice(-200))); }catch(x){} toast('Добавлено в планы · напомним'); } } };
}
function planHtml(m){
  let d; try{ d=JSON.parse(String(m.content).slice(9)); }catch(e){ return '<div class="bw">План</div>'; } if(!d||typeof d!=='object') d={};
  const mine=m.sender_id===me?.id, cur=esc(String(d.cur||'₸').slice(0,4)), ok=mine||plnOkSet().has(String(d.k||m.id));
  const dt=d.d&&/^\d{4}-\d\d-\d\d$/.test(d.d)?d.d.split('-').reverse().join('.')+(d.tm?' · '+esc(String(d.tm).slice(0,5)):''):'';
  const ld={60:'за 1 час',180:'за 3 часа',1440:'за день',4320:'за 3 дня'}[+d.lead]||'заранее';
  const foot=ok?`<div class="bw-f">✓ В ваших планах · напомним ${ld}</div>`:`<button type="button" class="bw-btn" data-plok="${esc(m.id)}">Добавить в мои планы 🔔</button>`;
  return `<div class="bw bw-d"><div class="bw-h"><i class="bw-lg"></i><b>Мой бюджет</b><small>${d.t==='sp'?'Общий платёж':'Совместный план'}</small></div><div class="bw-l">${esc(String(d.n||'План').slice(0,40))}</div>${d.a>0?`<div class="bw-b">${budFmt(+d.a)}<i>${cur}</i></div>`:''}${dt?`<div class="bw-c"><span>Когда</span><b>${dt}</b></div>`:''}${d.pl?`<div class="bw-c"><span>Где</span><b>${esc(String(d.pl).slice(0,60))}</b></div>`:''}${foot}</div>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-plok]'); if(!b) return; e.stopPropagation(); e.preventDefault();
  const m=msgMap.get(b.dataset.plok); if(!m) return; let d; try{ d=JSON.parse(String(m.content).slice(9)); }catch(x){ return; }
  d.k=String(d.k||m.id); if(budAddPlan(d)){ const s=plnOkSet(); s.add(d.k); try{ localStorage.setItem(PLN_OK,JSON.stringify([...s].slice(-200))); }catch(x){} toast('Добавлено · напомним'); b.outerHTML='<div class="bw-f">✓ В ваших планах · напомним</div>'; }
},true);

/* 0.64.9: APK на весь экран — высоту системных полос передаёт Android */
function spheraInsets(t,b){ const d=document.documentElement; d.classList.add('edge'); d.style.setProperty('--sat',t+'px'); d.style.setProperty('--sab',b+'px'); }

/* ======== 0.64.23: «Музыка» и «Поделиться» ======== */
(()=>{
const au=new Audio(); let tab='phone', list=[], queue=[], qi=-1, blobUrl='', q='', req=0;
const AU='https://api.audius.co/v1', RB=['https://de1.api.radio-browser.info','https://fi1.api.radio-browser.info','https://all.api.radio-browser.info'];
const db=()=>new Promise((res,rej)=>{ const r=indexedDB.open('kotak_music',1); r.onupgradeneeded=()=>r.result.createObjectStore('tracks',{keyPath:'id',autoIncrement:true}); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });
const tx=async(mode,fn)=>{ const d=await db(); return new Promise((res,rej)=>{ const t=d.transaction('tracks',mode), r=fn(t.objectStore('tracks')); t.oncomplete=()=>{ d.close(); res(r&&r.result); }; t.onerror=t.onabort=()=>{ d.close(); rej(t.error); }; }); };
const getJson=async u=>{ const r=await fetch(u); if(!r.ok) throw new Error('ошибка '+r.status); return r.json(); };

const loaders={
  phone:async()=>((await tx('readonly',s=>s.getAll()))||[]).map(x=>({key:'p'+x.id,dbId:x.id,title:x.name.replace(/\.[^.]+$/,''),sub:fmtSize(x.size),blob:x.blob})),
  audius:async()=>{ const j=await getJson(q?`${AU}/tracks/search?query=${encodeURIComponent(q)}&app_name=SPHERA`:`${AU}/tracks/trending?app_name=SPHERA`);
    return (j.data||[]).filter(x=>x.is_streamable!==false).slice(0,50).map(x=>({key:'a'+x.id,title:x.title,sub:(x.user?.name||'')+' · Audius',art:x.artwork?.['150x150']||'',src:`${AU}/tracks/${encodeURIComponent(x.id)}/stream?app_name=SPHERA`})); },
  radio:async()=>{ const p=`/json/stations/search?hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=80&`+(q?'name='+encodeURIComponent(q):'countrycode=KZ'); let err;
    for(const h of RB){ try{ const j=await getJson(h+p); return j.filter(s=>/^https:/.test(s.url_resolved||'')&&!s.hls).map(s=>({key:'r'+s.stationuuid,title:(s.name||'').trim(),sub:'Радио'+(s.country?' · '+s.country:''),art:/^https:/.test(s.favicon||'')?s.favicon:'',src:s.url_resolved,live:true})); }catch(e){ err=e; } }
    throw err; }
};

function page(){
  let el=$('muspage'); if(el) return el;
  el=document.createElement('section'); el.className='page'; el.id='muspage'; el.hidden=true;
  el.innerHTML=`<header class="page-head"><button type="button" class="round" data-mu="back" aria-label="Назад"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>Музыка</h2></header>
  <div class="mu-tabs">${[['phone','С телефона'],['audius','Audius'],['radio','Радио']].map(t=>`<button type="button" data-mt="${t[0]}">${t[1]}</button>`).join('')}</div>
  <form class="mu-find" id="mu-find"><input id="mu-q" type="search" placeholder="Поиск" autocomplete="off"></form>
  <div class="mu-list" id="mu-list"></div>
  <div class="mu-bar" id="mu-bar" hidden><i class="mu-prog"><b id="mu-prog"></b></i><span><b id="mu-t"></b><small id="mu-s"></small></span><button type="button" data-mu="prev" aria-label="Назад">⏮</button><button type="button" data-mu="toggle" id="mu-pp" aria-label="Пауза"></button><button type="button" data-mu="next" aria-label="Дальше">⏭</button><button type="button" data-mu="stop" aria-label="Выключить">✕</button></div>
  <input type="file" id="mu-in" accept="audio/*" multiple hidden>`;
  $('budpage').parentNode.appendChild(el);
  el.onclick=async e=>{
    const t=e.target.closest('[data-mt]'); if(t){ tab=t.dataset.mt; q=''; $('mu-q').value=''; return load(); }
    const a=e.target.closest('[data-mu]'); if(a){ const k=a.dataset.mu; if(k==='back') return closePage(); if(k==='add') return $('mu-in').click(); return window.sphMusic(k); }
    const d=e.target.closest('[data-del]'); if(d){ await tx('readwrite',s=>s.delete(+d.dataset.del)); return load(); }
    const i=e.target.closest('[data-i]'); if(i){ const n=+i.dataset.i; if(queue[qi]?.key===list[n].key) return window.sphMusic('toggle'); queue=list.slice(); play(n); }
  };
  $('mu-find').onsubmit=e=>{ e.preventDefault(); q=$('mu-q').value.trim(); $('mu-q').blur(); load(); };
  $('mu-in').onchange=async e=>{ const fs=[...e.target.files]; e.target.value='';
    try{ for(const f of fs){ if(f.size>50*1024*1024){ toast('Файл больше 50 МБ'); continue; } await tx('readwrite',s=>s.add({name:f.name||'Песня',size:f.size,blob:f})); } }
    catch(err){ toast('Не добавилось: мало места на телефоне'); }
    load(); };
  return el;
}
function paintList(){
  const el=$('mu-list'); if(!el) return; const cur=queue[qi]?.key;
  const add=tab==='phone'?'<button type="button" class="mu-add" data-mu="add">+ Добавить песни</button>':'';
  el.innerHTML=add+(list.length?list.map((x,n)=>`<div class="mu-row${x.key===cur?' on':''}"><button type="button" class="mu-main" data-i="${n}"><span class="mu-art">${x.art?`<img src="${esc(x.art)}" alt="" loading="lazy">`:'♪'}</span><span class="mu-tx"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span></button>${x.dbId?`<button type="button" data-del="${x.dbId}" aria-label="Убрать">✕</button>`:''}</div>`).join(''):`<p class="muted">${tab==='phone'?'Здесь будут твои песни':'Ничего не найдено'}</p>`);
}
async function load(){
  const my=++req; $('muspage').querySelectorAll('[data-mt]').forEach(b=>b.classList.toggle('on',b.dataset.mt===tab));
  $('mu-find').hidden=tab==='phone'; $('mu-list').innerHTML='<p class="muted">Загружаю…</p>';
  try{ const r=await loaders[tab](); if(my!==req) return; list=r; paintList(); }
  catch(e){ if(my===req) $('mu-list').innerHTML=`<p class="muted">Не загрузилось: ${esc(e.message||e)}</p>`; }
}
function paintBar(){
  const x=queue[qi], bar=$('mu-bar'); let fab=$('mu-fab');
  if(!fab){ fab=document.createElement('button'); fab.type='button'; fab.id='mu-fab'; fab.textContent='♪'; fab.setAttribute('aria-label','Музыка'); fab.onclick=open; document.body.appendChild(fab); }
  fab.hidden=!x||au.paused||($('muspage')&&!$('muspage').hidden);
  if(!bar) return; bar.hidden=!x; if(!x) return;
  $('mu-t').textContent=x.title; $('mu-s').textContent=x.sub; $('mu-pp').textContent=au.paused?'▶':'⏸';
}
function sync(){
  paintBar(); const x=queue[qi]; if(!x) return;
  try{ window.KotakNative?.music?.(x.title,x.sub,!au.paused); }catch(_){}
  if('mediaSession' in navigator){ navigator.mediaSession.metadata=new MediaMetadata({title:x.title,artist:x.sub});
    for(const [a,k] of [['play','play'],['pause','pause'],['previoustrack','prev'],['nexttrack','next']]) navigator.mediaSession.setActionHandler(a,()=>window.sphMusic(k)); }
}
function play(n){
  if(!queue.length) return; qi=(n+queue.length)%queue.length; const x=queue[qi];
  stopVoice(); if(blobUrl) URL.revokeObjectURL(blobUrl); blobUrl=x.blob?URL.createObjectURL(x.blob):'';
  au.src=blobUrl||x.src; au.play().catch(e=>{ if(e.name!=='AbortError') toast('Не играет: '+(e.message||e)); }); sync(); paintList();
}
function stop(){ au.pause(); au.removeAttribute('src'); queue=[]; qi=-1; try{ window.KotakNative?.musicStop?.(); }catch(_){} if('mediaSession' in navigator) navigator.mediaSession.metadata=null; paintBar(); paintList(); }
window.sphMusic=k=>{ if(k==='stop') return stop(); if(!queue[qi]) return;
  if(k==='next') play(qi+1); else if(k==='prev') play(qi-1); else if(k==='pause') au.pause(); else if(k==='play') au.play().catch(()=>{}); else au.paused?au.play().catch(()=>{}):au.pause(); };
window.sphMusicPause=()=>{ if(!au.paused) au.pause(); };
au.onplay=au.onpause=sync;
au.onended=()=>{ if(!queue[qi]?.live) play(qi+1); };
au.ontimeupdate=()=>{ const p=$('mu-prog'); if(p) p.style.width=(Number.isFinite(au.duration)&&au.duration>0?au.currentTime/au.duration*100:0)+'%'; };
au.onerror=()=>{ if(au.getAttribute('src')) toast('Не удалось включить этот трек'); };
/* звонок (живой поток) ставит музыку на паузу */
const origPlay=HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play=function(){ if(this!==au&&this.srcObject&&!this.muted) window.sphMusicPause(); return origPlay.call(this); };
function open(){ const el=page(); if(el.hidden){ openPage(el); load(); } paintBar(); }
window.addEventListener('popstate',()=>setTimeout(paintBar,0));
$('m-music').onclick=()=>{ $('menu').hidden=true; open(); };
})();

/* ---- приём из меню «Поделиться» (только APK) ---- */
function handleShare(){
  if(!me||!window.KotakNative?.takeShare) return; let s=''; try{ s=window.KotakNative.takeShare()||''; }catch(e){} if(!s) return;
  let d; try{ d=JSON.parse(s); }catch(e){ return; }
  if(!d.text&&!d.files?.length) return toast('Не удалось получить файл (не больше 50 МБ)');
  document.getElementById('share-sheet')?.remove();
  const el=document.createElement('div'); el.className='sheet'; el.id='share-sheet';
  el.innerHTML=`<div class="sheet-body"><h4>Отправить в чат</h4><div class="fl">${chats.filter(c=>!c.gone).map(c=>`<button type="button" data-sc="${esc(c.id)}">${esc(c.title)}</button>`).join('')||'<p class="muted">Нет чатов</p>'}</div><button type="button" class="muted" data-x>Отмена</button></div>`;
  el.onclick=async e=>{ if(e.target===el||e.target.closest('[data-x]')) return el.remove();
    const b=e.target.closest('[data-sc]'); if(!b) return; const c=chats.find(x=>String(x.id)===b.dataset.sc); el.remove(); if(!c) return;
    closeAllPages(); await openChat(c); if(current?.id!==c.id) return;
    if(d.text){ const t=$('text'); t.value=d.text.slice(0,4000); t.dispatchEvent(new Event('input')); }
    const media=[];
    for(const f of d.files||[]){ try{ const blob=await (await fetch(window.Capacitor.convertFileSrc('file://'+f.path))).blob(); const file=new File([blob],f.name,{type:f.type||blob.type});
        if(/^(image|video)\//.test(file.type)) media.push(file); else await sendDoc(file); }catch(err){ toast('Не удалось открыть файл'); } }
    if(media.length) medOpen(media);
  };
  document.body.appendChild(el);
}
