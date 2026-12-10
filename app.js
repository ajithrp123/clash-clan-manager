"use strict";
/* Clan War Manager — demo mode (localStorage) + Supabase mode */
const $ = (id) => document.getElementById(id);
const cfg = window.APP_CONFIG || {};
const DEMO = !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY;
const LS_KEY = "clashClanManagerDemoV1";
let sb = null;
if (!DEMO && window.supabase) sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function fmtDate(v){ if(!v) return "time TBC"; const d=new Date(v); return isNaN(d)?esc(v):d.toLocaleString([], {dateStyle:"medium", timeStyle:"short"}); }
function toLocalInput(v){ if(!v) return ""; const d=new Date(v); if(isNaN(d)) return ""; const p=(n)=>String(n).padStart(2,"0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function msg(text, isError=false){ const el=$("globalMsg"); el.textContent=text||""; el.classList.toggle("error", !!isError); if(text) setTimeout(()=>{ if(el.textContent===text) el.textContent=""; }, 5000); }

let state = { user:null, profile:null, profiles:[], accounts:[], clans:[], wars:[], assignments:[] };
const isAdmin = () => state.profile && state.profile.role === "admin";
const profileById = (id) => state.profiles.find(p => p.id === id);
const accountById = (id) => state.accounts.find(a => a.id === id);
const clanById = (id) => state.clans.find(c => c.id === id);
const warById = (id) => state.wars.find(w => w.id === id);

/* ---------------- Demo data ---------------- */
function demoSeed(){
  const now = Date.now(), h = 3600e3;
  const p1={id:"demo-admin",name:"You (Admin)",whatsapp:"+919876543210",role:"admin"};
  const p2={id:"demo-p2",name:"Arjun",whatsapp:"+919123456780",role:"player"};
  const p3={id:"demo-p3",name:"Priya",whatsapp:"+919876501234",role:"player"};
  const p4={id:"demo-p4",name:"Kenji",whatsapp:"+819012345678",role:"player"};
  const clans=[1,2,3,4,5].map(n=>({id:"clan-"+n,name:"Clan "+n,clan_tag:"#CLAN"+n}));
  const accounts=[
    {id:"acc-1",owner_id:p1.id,ign:"DragonKing",player_tag:"#AAA111",town_hall:16,war_status:"in"},
    {id:"acc-2",owner_id:p1.id,ign:"DragonKing Mini",player_tag:"#AAA222",town_hall:13,war_status:"in"},
    {id:"acc-3",owner_id:p2.id,ign:"ArjunOP",player_tag:"#BBB111",town_hall:15,war_status:"in"},
    {id:"acc-4",owner_id:p2.id,ign:"Arjun Alt",player_tag:"#BBB222",town_hall:12,war_status:"out"},
    {id:"acc-5",owner_id:p3.id,ign:"PriyaQueen",player_tag:"#CCC111",town_hall:14,war_status:"in"},
    {id:"acc-6",owner_id:p4.id,ign:"KenjiSan",player_tag:"#DDD111",town_hall:15,war_status:"in"}
  ];
  const wars=[
    {id:"war-1",clan_id:"clan-1",type:"daily",opponent:"Enemy Clan A",starts_at:new Date(now-2*h).toISOString(),ends_at:new Date(now+20*h).toISOString(),team_size:15},
    {id:"war-2",clan_id:"clan-2",type:"cwl",opponent:"CWL Opponent B",starts_at:new Date(now-5*h).toISOString(),ends_at:new Date(now+17*h).toISOString(),team_size:15},
    {id:"war-3",clan_id:"clan-3",type:"daily",opponent:"Enemy Clan C",starts_at:new Date(now+24*h).toISOString(),ends_at:new Date(now+48*h).toISOString(),team_size:10}
  ];
  const assignments=[
    {id:"as-1",war_id:"war-1",account_id:"acc-1",attacks_done:2,stars:5},
    {id:"as-2",war_id:"war-1",account_id:"acc-3",attacks_done:1,stars:3},
    {id:"as-3",war_id:"war-1",account_id:"acc-5",attacks_done:0,stars:0},
    {id:"as-4",war_id:"war-2",account_id:"acc-2",attacks_done:0,stars:0},
    {id:"as-5",war_id:"war-2",account_id:"acc-6",attacks_done:1,stars:2}
  ];
  return {profiles:[p1,p2,p3,p4],accounts,clans,wars,assignments,currentUserId:p1.id};
}
function loadDemo(){
  let data;
  try { data = JSON.parse(localStorage.getItem(LS_KEY)); } catch(e){ data = null; }
  if (!data || !data.profiles) { data = demoSeed(); localStorage.setItem(LS_KEY, JSON.stringify(data)); }
  state.profiles=data.profiles; state.accounts=data.accounts; state.clans=data.clans;
  state.wars=data.wars; state.assignments=data.assignments;
  state.user={id:data.currentUserId};
  state.profile=profileById(data.currentUserId) || state.profiles[0];
}
function saveDemo(){
  if(!DEMO) return;
  localStorage.setItem(LS_KEY, JSON.stringify({
    profiles:state.profiles, accounts:state.accounts, clans:state.clans,
    wars:state.wars, assignments:state.assignments, currentUserId:state.user.id
  }));
}

/* ---------------- Supabase data ---------------- */
async function loadSupabase(){
  const {data:{session}} = await sb.auth.getSession();
  state.user = session ? session.user : null;
  if(!state.user){ render(); return; }
  const [profiles,accounts,clans,wars,assignments] = await Promise.all([
    sb.from("profiles").select("*").order("name"),
    sb.from("clash_accounts").select("*").order("ign"),
    sb.from("clans").select("*").order("name"),
    sb.from("wars").select("*").order("starts_at",{ascending:true}),
    sb.from("assignments").select("*")
  ]);
  for (const r of [profiles,accounts,clans,wars,assignments]) if(r.error) throw r.error;
  state.profiles=profiles.data||[]; state.accounts=accounts.data||[];
  state.clans=clans.data||[]; state.wars=wars.data||[]; state.assignments=assignments.data||[];
  state.profile = profileById(state.user.id) || null;
  render();
}
async function sbWrite(promise){
  const {error} = await promise;
  if(error) throw error;
  await loadSupabase();
}

/* Generic create/update/delete for a collection */
async function saveRow(table, demoList, row){
  if(DEMO){
    const i = demoList.findIndex(x=>x.id===row.id);
    if(i>=0) demoList[i]={...demoList[i],...row}; else demoList.push(row);
    saveDemo(); render(); return;
  }
  const payload={...row}; if(!payload.id || String(payload.id).startsWith("tmp-")) delete payload.id;
  if(row.id && !String(row.id).startsWith("tmp-")){
    await sbWrite(sb.from(table).update(payload).eq("id", row.id));
  } else {
    await sbWrite(sb.from(table).insert(payload));
  }
}
async function deleteRow(table, demoList, id){
  if(DEMO){
    const i=demoList.findIndex(x=>x.id===id); if(i>=0) demoList.splice(i,1);
    saveDemo(); render(); return;
  }
  await sbWrite(sb.from(table).delete().eq("id", id));
}

/* ---------------- Rendering ---------------- */
function pendingAssignments(){
  const f = $("pendingWarFilter") ? $("pendingWarFilter").value : "";
  return state.assignments
    .filter(a => Number(a.attacks_done) < 2 && (!f || a.war_id === f))
    .sort((a,b)=> Number(a.attacks_done)-Number(b.attacks_done));
}
function warTitle(w){
  const clan = clanById(w.clan_id);
  return `${clan?clan.name:"Clan"} · ${w.type==="cwl"?"CWL":"Daily war"}${w.opponent?" vs "+w.opponent:""}`;
}
function render(){
  const loggedIn = DEMO || !!state.user;
  $("modeBadge").textContent = DEMO ? "DEMO MODE" : (state.user ? "Shared app · signed in" : "Shared app");
  $("demoBanner").classList.toggle("hidden", !DEMO);
  $("authCard").classList.toggle("hidden", DEMO || !!state.user);
  $("appMain").classList.toggle("hidden", !loggedIn);
  $("signOutBtn").classList.toggle("hidden", DEMO || !state.user);
  if(!loggedIn) return;

  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden", !isAdmin()));
  if(DEMO) $("demoRole").value = isAdmin() ? "admin" : "player";

  // Profile form
  if(state.profile){
    if(document.activeElement !== $("profileName")) $("profileName").value = state.profile.name||"";
    if(document.activeElement !== $("profileWhatsapp")) $("profileWhatsapp").value = state.profile.whatsapp||"";
    $("profileRole").textContent = "Role: " + state.profile.role;
  } else {
    $("profileRole").textContent = "New player — save your profile";
  }

  const inCount=state.accounts.filter(a=>a.war_status==="in").length;
  const pending=state.assignments.filter(a=>Number(a.attacks_done)<2).length;
  $("pendingCount").textContent = pending ? String(pending) : "";
  $("stats").innerHTML = [
    [state.profiles.length,"Players"],[state.accounts.length,"Accounts"],
    [inCount,"Accounts IN"],[state.accounts.length-inCount,"Accounts OUT"],
    [state.clans.length,"Clans"],[state.wars.length,"Wars / CWL"],
    [pending,"Pending attacks"]
  ].map(([n,l])=>`<div class="stat"><b>${n}</b><span>${l}</span></div>`).join("");

  // Selects (preserve current values where possible)
  const keep=(id,html)=>{const el=$(id),v=el.value;el.innerHTML=html;if([...el.options].some(o=>o.value===v))el.value=v;};
  keep("accountOwner", state.profiles.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join(""));
  $("accountOwnerWrap").classList.toggle("hidden", !isAdmin());
  keep("warClan", state.clans.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(""));
  keep("pendingWarFilter", `<option value="">All wars</option>`+state.wars.map(w=>`<option value="${esc(w.id)}">${esc(warTitle(w))}</option>`).join(""));

  renderDashboardWars(); renderAccounts(); renderPlayers(); renderClans(); renderWars(); renderPending();
}
function empty(text){ return `<div class="empty">${esc(text)}</div>`; }
function renderDashboardWars(){
  const wars=[...state.wars].sort((a,b)=>new Date(a.ends_at||0)-new Date(b.ends_at||0));
  $("dashboardWars").innerHTML = wars.length ? wars.map(w=>{
    const list=state.assignments.filter(a=>a.war_id===w.id);
    const done=list.filter(a=>Number(a.attacks_done)>=2).length;
    return `<div class="item"><div class="item-head"><h3>${esc(warTitle(w))}</h3>
      <span class="tag ${w.type==="cwl"?"cwl":""}">${w.type==="cwl"?"CWL":"Daily"}</span></div>
      <div class="meta">Team size ${esc(w.team_size||"-")} · Assigned ${list.length} · Finished ${done}/${list.length}<br>
      Starts ${fmtDate(w.starts_at)} · Ends ${fmtDate(w.ends_at)}</div></div>`;
  }).join("") : empty("No wars yet. Admin can create one in Clans & Wars.");
}
function canEditAccount(a){ return isAdmin() || (state.user && a.owner_id===state.user.id); }
function renderAccounts(){
  const q=($("accountSearch").value||"").toLowerCase();
  const f=$("accountStatusFilter").value;
  const list=state.accounts.filter(a=>{
    const owner=profileById(a.owner_id);
    const hay=`${a.ign} ${a.player_tag||""} ${owner?owner.name:""}`.toLowerCase();
    return (!q||hay.includes(q)) && (!f||a.war_status===f);
  });
  $("accountsList").innerHTML = list.length ? list.map(a=>{
    const owner=profileById(a.owner_id);
    return `<div class="item"><div class="item-head">
      <div><h3>${esc(a.ign)} <span class="tag ${a.war_status}">${a.war_status==="in"?"✅ IN":"🚫 OUT"}</span></h3>
      <div class="meta">TH${esc(a.town_hall||"-")} · ${esc(a.player_tag||"no tag")} · Owner: ${esc(owner?owner.name:"Unknown")}</div></div>
      ${canEditAccount(a)?`<div class="row">
        <button class="btn small" data-action="toggle-status" data-id="${esc(a.id)}">${a.war_status==="in"?"Set OUT":"Set IN"}</button>
        <button class="btn small ghost" data-action="edit-account" data-id="${esc(a.id)}">Edit</button>
        <button class="btn small danger" data-action="delete-account" data-id="${esc(a.id)}">Delete</button>
      </div>`:""}
    </div></div>`;
  }).join("") : empty("No accounts match. Add your first account above.");
}
function renderPlayers(){
  if(!isAdmin()) return;
  $("playersList").innerHTML = state.profiles.length ? state.profiles.map(p=>{
    const accs=state.accounts.filter(a=>a.owner_id===p.id);
    return `<div class="item"><div class="item-head"><div>
      <h3>${esc(p.name)} <span class="tag">${esc(p.role)}</span></h3>
      <div class="meta">WhatsApp: ${esc(p.whatsapp||"not added")} · ${accs.length} account(s): ${accs.map(a=>esc(a.ign)).join(", ")||"none"}</div>
      </div>
    </div></div>`;
  }).join("") : empty("No players yet.");
}
function renderClans(){
  $("clansList").innerHTML = state.clans.length ? state.clans.map(c=>{
    const wars=state.wars.filter(w=>w.clan_id===c.id).length;
    return `<div class="item"><div class="item-head"><div>
      <h3>${esc(c.name)}</h3><div class="meta">${esc(c.clan_tag||"no tag")} · ${wars} war(s)</div></div>
      ${isAdmin()?`<div class="row">
        <button class="btn small ghost" data-action="edit-clan" data-id="${esc(c.id)}">Edit</button>
        <button class="btn small danger" data-action="delete-clan" data-id="${esc(c.id)}">Delete</button>
      </div>`:""}
    </div></div>`;
  }).join("") : empty("No clans yet.");
}
function renderWars(){
  $("warsList").innerHTML = state.wars.length ? state.wars.map(w=>{
    const list=state.assignments.filter(a=>a.war_id===w.id);
    const assignedIds=new Set(list.map(a=>a.account_id));
    const available=state.accounts.filter(a=>a.war_status==="in" && !assignedIds.has(a.id));
    const rows=list.map(a=>{
      const acc=accountById(a.account_id); if(!acc) return "";
      const owner=profileById(acc.owner_id);
      return `<div class="assign-row">
        <div><strong>${esc(acc.ign)}</strong> <span class="meta">TH${esc(acc.town_hall||"-")} · ${esc(owner?owner.name:"")}</span></div>
        <label class="meta">Attacks
          <select data-assign-attacks="${esc(a.id)}" ${isAdmin()?"":"disabled"}>
            ${[0,1,2].map(n=>`<option value="${n}" ${Number(a.attacks_done)===n?"selected":""}>${n}/2</option>`).join("")}
          </select></label>
        <label class="meta">Stars
          <select data-assign-stars="${esc(a.id)}" ${isAdmin()?"":"disabled"}>
            ${[0,1,2,3,4,5,6].map(n=>`<option value="${n}" ${Number(a.stars||0)===n?"selected":""}>${n}★</option>`).join("")}
          </select></label>
        ${isAdmin()?`<button class="btn small danger" data-action="remove-assignment" data-id="${esc(a.id)}">Remove</button>`:"<span></span>"}
      </div>`;
    }).join("");
    return `<div class="item">
      <div class="item-head"><div><h3>${esc(warTitle(w))}</h3>
      <div class="meta">Team size ${esc(w.team_size||"-")} · Assigned ${list.length} · Starts ${fmtDate(w.starts_at)} · Ends ${fmtDate(w.ends_at)}</div></div>
      ${isAdmin()?`<div class="row">
        <button class="btn small ghost" data-action="edit-war" data-id="${esc(w.id)}">Edit</button>
        <button class="btn small danger" data-action="delete-war" data-id="${esc(w.id)}">Delete</button>
      </div>`:""}</div>
      ${rows || '<p class="meta">No accounts assigned yet.</p>'}
      ${isAdmin()?`<form class="row assign-form" data-war="${esc(w.id)}" style="margin-top:12px">
        <select required aria-label="Account to assign">
          <option value="">Assign an IN account…</option>
          ${available.map(a=>{const o=profileById(a.owner_id);return `<option value="${esc(a.id)}">${esc(a.ign)} (TH${esc(a.town_hall||"-")}${o?" · "+esc(o.name):""})</option>`;}).join("")}
        </select>
        <button class="btn small primary" type="submit">Assign</button>
      </form>`:""}
    </div>`;
  }).join("") : empty("No wars yet. Admin can create a daily war or CWL round above.");
}
function renderPending(){
  const list=pendingAssignments();
  $("pendingList").innerHTML = list.length ? list.map(a=>{
    const acc=accountById(a.account_id), war=warById(a.war_id);
    const owner=acc?profileById(acc.owner_id):null;
    return `<div class="item"><div class="item-head"><div>
      <h3>${esc(acc?acc.ign:"Account")} — ${2-Number(a.attacks_done)} attack(s) left</h3>
      <div class="meta">${esc(owner?owner.name:"Unknown player")}${owner&&owner.whatsapp?" · WhatsApp: "+esc(owner.whatsapp):""} · ${esc(war?warTitle(war):"")} · Ends ${war?fmtDate(war.ends_at):""}<br>
      Attacks done: ${esc(a.attacks_done)}/2 · Stars: ${esc(a.stars||0)}</div></div>
    </div></div>`;
  }).join("") : empty("🎉 Everyone assigned has finished both attacks.");
}

/* ---------------- Events ---------------- */
document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b===btn));
  document.querySelectorAll(".tab-panel").forEach(p=>p.classList.add("hidden"));
  $("tab-"+btn.dataset.tab).classList.remove("hidden");
}));
$("accountSearch").addEventListener("input",renderAccounts);
$("accountStatusFilter").addEventListener("change",renderAccounts);
$("pendingWarFilter").addEventListener("change",renderPending);

if(DEMO){
  $("demoRole").addEventListener("change",(e)=>{
    // Demo-only role preview: switch current user to admin or first player.
    const target = e.target.value==="admin"
      ? state.profiles.find(p=>p.role==="admin")
      : state.profiles.find(p=>p.role!=="admin") || state.profiles[0];
    if(target){ state.user={id:target.id}; state.profile=target; saveDemo(); render(); }
  });
  $("resetDemoBtn").addEventListener("click",()=>{
    if(confirm("Reset demo data to the sample players, clans and wars?")){
      localStorage.removeItem(LS_KEY); loadDemo(); render(); msg("Demo data reset.");
    }
  });
}

let authMode="signin";
document.querySelectorAll("[data-auth]").forEach(b=>b.addEventListener("click",()=>{authMode=b.dataset.auth;}));
$("authForm").addEventListener("submit",async(e)=>{
  e.preventDefault(); if(DEMO) return;
  const email=$("authEmail").value.trim(), password=$("authPassword").value;
  try{
    const fn = authMode==="signup" ? sb.auth.signUp({email,password}) : sb.auth.signInWithPassword({email,password});
    const {data,error}=await fn; if(error) throw error;
    if(authMode==="signup" && !data.session){
      $("authMsg").textContent="Account created. Check your email to confirm, then sign in. (Or disable email confirmation in Supabase Auth settings for a private team app.)";
      return;
    }
    await loadSupabase(); msg("Signed in. Now save your profile and add your Clash account(s).");
  }catch(err){ $("authMsg").textContent=err.message; $("authMsg").classList.add("error"); }
});
$("signOutBtn").addEventListener("click",async()=>{ if(sb){await sb.auth.signOut(); state.user=null; state.profile=null; render();} });

$("profileForm").addEventListener("submit",async(e)=>{
  e.preventDefault();
  try{
    const row={id:state.user.id,name:$("profileName").value.trim(),whatsapp:$("profileWhatsapp").value.trim(),
               role:state.profile?state.profile.role:"player"};
    if(DEMO){
      const i=state.profiles.findIndex(p=>p.id===row.id);
      if(i>=0) state.profiles[i]={...state.profiles[i],...row}; else state.profiles.push(row);
      state.profile=profileById(row.id); saveDemo(); render();
    } else {
      await sbWrite(sb.from("profiles").upsert(row));
    }
    msg("Profile saved.");
  }catch(err){ msg(err.message,true); }
});

$("accountForm").addEventListener("submit",async(e)=>{
  e.preventDefault();
  try{
    const id=$("accountId").value||uid();
    await saveRow("clash_accounts",state.accounts,{
      id, owner_id:isAdmin()?$("accountOwner").value:state.user.id,
      ign:$("accountIgn").value.trim(), player_tag:$("accountTag").value.trim()||null,
      town_hall:Number($("accountTh").value), war_status:$("accountStatus").value
    });
    e.target.reset(); $("accountId").value=""; $("accountFormTitle").textContent="Add a Clash account";
    $("accountCancelBtn").classList.add("hidden"); msg("Account saved.");
  }catch(err){ msg(err.message,true); }
});
$("accountCancelBtn").addEventListener("click",()=>{ $("accountForm").reset(); $("accountId").value=""; $("accountFormTitle").textContent="Add a Clash account"; $("accountCancelBtn").classList.add("hidden"); });

$("clanForm").addEventListener("submit",async(e)=>{
  e.preventDefault(); if(!isAdmin()) return;
  try{
    await saveRow("clans",state.clans,{id:$("clanId").value||uid(),name:$("clanName").value.trim(),clan_tag:$("clanTag").value.trim()||null});
    e.target.reset(); $("clanId").value=""; $("clanCancelBtn").classList.add("hidden"); msg("Clan saved.");
  }catch(err){ msg(err.message,true); }
});
$("clanCancelBtn").addEventListener("click",()=>{ $("clanForm").reset(); $("clanId").value=""; $("clanCancelBtn").classList.add("hidden"); });

$("warForm").addEventListener("submit",async(e)=>{
  e.preventDefault(); if(!isAdmin()) return;
  try{
    const starts=$("warStarts").value, ends=$("warEnds").value;
    await saveRow("wars",state.wars,{
      id:$("warId").value||uid(), clan_id:$("warClan").value, type:$("warType").value,
      opponent:$("warOpponent").value.trim()||null, team_size:Number($("warTeamSize").value),
      starts_at:starts?new Date(starts).toISOString():null,
      ends_at:ends?new Date(ends).toISOString():null
    });
    e.target.reset(); $("warId").value=""; $("warCancelBtn").classList.add("hidden"); msg("War saved. Now assign IN accounts below.");
  }catch(err){ msg(err.message,true); }
});
$("warCancelBtn").addEventListener("click",()=>{ $("warForm").reset(); $("warId").value=""; $("warCancelBtn").classList.add("hidden"); });

document.addEventListener("submit",async(e)=>{
  const form=e.target.closest(".assign-form"); if(!form) return;
  e.preventDefault();
  const accountId=form.querySelector("select").value; if(!accountId) return;
  try{
    await saveRow("assignments",state.assignments,{id:uid(),war_id:form.dataset.war,account_id:accountId,attacks_done:0,stars:0});
    msg("Account assigned to war.");
  }catch(err){ msg(err.message.includes("duplicate")||err.message.includes("unique")?"That account is already assigned to this war.":err.message,true); }
});
document.addEventListener("change",async(e)=>{
  const atk=e.target.closest("[data-assign-attacks]"), stars=e.target.closest("[data-assign-stars]");
  const el=atk||stars; if(!el) return;
  const id=atk?atk.dataset.assignAttacks:stars.dataset.assignStars;
  const row=state.assignments.find(a=>a.id===id); if(!row) return;
  try{
    await saveRow("assignments",state.assignments,{...row,
      attacks_done:atk?Number(el.value):Number(row.attacks_done),
      stars:stars?Number(el.value):Number(row.stars||0)});
  }catch(err){ msg(err.message,true); render(); }
});
document.addEventListener("click",async(e)=>{
  const btn=e.target.closest("[data-action]"); if(!btn) return;
  const {action,id}=btn.dataset;
  try{
    if(action==="toggle-status"){
      const a=accountById(id); await saveRow("clash_accounts",state.accounts,{...a,war_status:a.war_status==="in"?"out":"in"});
    }
    if(action==="edit-account"){
      const a=accountById(id); $("accountId").value=a.id; $("accountIgn").value=a.ign;
      $("accountTag").value=a.player_tag||""; $("accountTh").value=a.town_hall||15;
      $("accountStatus").value=a.war_status; if(isAdmin()) $("accountOwner").value=a.owner_id;
      $("accountFormTitle").textContent="Edit account: "+a.ign; $("accountCancelBtn").classList.remove("hidden");
      window.scrollTo({top:0,behavior:"smooth"});
    }
    if(action==="delete-account" && confirm("Delete this Clash account?")) await deleteRow("clash_accounts",state.accounts,id);
    if(action==="edit-clan"){
      const c=clanById(id); $("clanId").value=c.id; $("clanName").value=c.name; $("clanTag").value=c.clan_tag||"";
      $("clanCancelBtn").classList.remove("hidden");
    }
    if(action==="delete-clan" && confirm("Delete this clan? Its wars will also be deleted.")){
      if(DEMO){ const warIds=state.wars.filter(w=>w.clan_id===id).map(w=>w.id);
        state.assignments=state.assignments.filter(a=>!warIds.includes(a.war_id));
        state.wars=state.wars.filter(w=>w.clan_id!==id); }
      await deleteRow("clans",state.clans,id);
    }
    if(action==="edit-war"){
      const w=warById(id); $("warId").value=w.id; $("warClan").value=w.clan_id; $("warType").value=w.type;
      $("warOpponent").value=w.opponent||""; $("warTeamSize").value=w.team_size||15;
      $("warStarts").value=toLocalInput(w.starts_at); $("warEnds").value=toLocalInput(w.ends_at);
      $("warCancelBtn").classList.remove("hidden"); window.scrollTo({top:0,behavior:"smooth"});
    }
    if(action==="delete-war" && confirm("Delete this war and its assignments?")){
      if(DEMO) state.assignments=state.assignments.filter(a=>a.war_id!==id);
      await deleteRow("wars",state.wars,id);
    }
    if(action==="remove-assignment") await deleteRow("assignments",state.assignments,id);
  }catch(err){ msg(err.message,true); }
});

/* ---------------- Init ---------------- */
$("accountTh").innerHTML = Array.from({length:19},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===15?"selected":""}>TH${n}</option>`).join("");
(async function init(){
  try{
    if(DEMO){ loadDemo(); render(); }
    else {
      if(!sb){ msg("Supabase library failed to load. Check your internet connection.",true); return; }
      sb.auth.onAuthStateChange(()=>{ loadSupabase().catch(err=>msg(err.message,true)); });
      await loadSupabase();
    }
  }catch(err){ msg(err.message,true); render(); }
})();
