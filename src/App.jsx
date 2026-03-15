import { useState, useEffect, useRef, useCallback } from "react";

const MODEL = "claude-sonnet-4-20250514";
const ACCENT = "#00FFB2";
const HAWK_C = "#FF4D6D";
const DOVE_C = "#38BDF8";
const NEUT_C = "#FCD34D";
const DIM = "rgba(180,210,220,0.45)";

const TABS = [
  { id: "calendar", label: "Economic Calendar", icon: "◈" },
  { id: "members",  label: "Member Tracker",    icon: "◉" },
  { id: "meetings", label: "Meeting Statements", icon: "◆" },
  { id: "policy",   label: "Policy Timeline",   icon: "◇" },
];

const HEADERS = {
  "Content-Type": "application/json",
  "anthropic-dangerous-direct-browser-access": "true",
};

async function askClaude(systemPrompt, userPrompt) {
  const tools = [{ type: "web_search_20250305", name: "web_search" }];
  const messages = [{ role: "user", content: userPrompt }];

  for (let i = 0; i < 8; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        tools,
        system: systemPrompt,
        messages,
      }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));

    const content = data.content || [];

    if (data.stop_reason === "end_turn") {
      return content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    }

    const toolUses = content.filter(b => b.type === "tool_use");
    if (!toolUses.length) {
      return content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    }

    messages.push({ role: "assistant", content });

    const toolResults = toolUses.map(tu => ({
      type: "tool_result",
      tool_use_id: tu.id,
      content: Array.isArray(tu.content) ? tu.content : [{ type: "text", text: JSON.stringify(tu.input) }],
    }));
    messages.push({ role: "user", content: toolResults });
  }

  throw new Error("Tool loop exceeded max iterations");
}

function parseJSON(text, fallback) {
  try {
    const clean = text.replace(/```json|```/g, "").trim();
    const s = clean.indexOf("[") !== -1 ? clean.indexOf("[") : clean.indexOf("{");
    const e = clean.lastIndexOf("]") !== -1 ? clean.lastIndexOf("]") : clean.lastIndexOf("}");
    return JSON.parse(clean.slice(s, e + 1));
  } catch { return fallback; }
}

function LiveDot() {
  return <span style={{ display:"inline-block", width:7, height:7, borderRadius:"50%", background:ACCENT, marginRight:6, animation:"blink 1.2s step-start infinite" }} />;
}

function Skeleton({ rows = 5 }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10, padding:"10px 0" }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ height:42, borderRadius:5, background:`linear-gradient(90deg,rgba(255,255,255,0.04) 25%,rgba(0,255,178,0.06) 50%,rgba(255,255,255,0.04) 75%)`, backgroundSize:"200% 100%", animation:`shimmer 1.6s infinite ${i*0.1}s`, opacity:1-i*0.1 }} />
      ))}
    </div>
  );
}

function StanceBadge({ stance }) {
  const s = (stance||"").toLowerCase();
  const color = s==="hawk"?HAWK_C:s==="dove"?DOVE_C:NEUT_C;
  const icon  = s==="hawk"?"▲":s==="dove"?"▼":"●";
  return (
    <span style={{ fontSize:9, letterSpacing:1.2, fontWeight:700, textTransform:"uppercase", padding:"3px 9px", borderRadius:3, background:`${color}18`, color, border:`1px solid ${color}50`, fontFamily:"inherit", whiteSpace:"nowrap" }}>
      {icon} {s||"—"}
    </span>
  );
}

function ImpBadge({ level }) {
  const l = (level||"").toLowerCase();
  const c = {critical:"#FF3B5C",high:"#F97316",medium:ACCENT,low:"#6B7280"}[l]||"#6B7280";
  return <span style={{ fontSize:9, letterSpacing:1, textTransform:"uppercase", padding:"2px 8px", borderRadius:3, fontFamily:"inherit", background:`${c}18`, color:c, border:`1px solid ${c}40` }}>{l||"—"}</span>;
}

function Row({ label, content, accent }) {
  if (!content) return null;
  return (
    <div style={{ marginBottom:16 }}>
      <div style={{ fontSize:9, letterSpacing:2, color:"rgba(180,210,220,0.35)", marginBottom:6 }}>{label}</div>
      <div style={{ fontSize:12, color:"rgba(200,220,235,0.82)", lineHeight:1.8, padding:"10px 14px", borderLeft:`2px solid ${accent}60`, background:`${accent}05`, borderRadius:"0 4px 4px 0" }}>{content}</div>
    </div>
  );
}

function CalendarSection() {
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [filter,setFilter]=useState("all");
  const [error,setError]=useState(null);

  const load = useCallback(async()=>{
    setLoading(true);setError(null);setData(null);
    try {
      const raw = await askClaude(
        `You are a Eurozone economic data analyst. Return ONLY valid JSON array. No markdown, no explanation. Each item: {"date":"MMM DD YYYY","time":"HH:MM CET","event":"string","actual":"string or null","forecast":"string","previous":"string","importance":"critical|high|medium|low","beat":true|false|null,"country":"string"}`,
        `Search for the most recent and upcoming Eurozone/ECB economic data releases for March and April 2025. Include CPI, GDP, PMI, unemployment, PPI, ECB rate decisions, German ifo, ZEW. Return JSON array of 14-18 items sorted by date.`
      );
      const parsed = parseJSON(raw,[]);
      if(parsed.length) setData(parsed); else setError("Could not parse data. Raw: "+raw.slice(0,300));
    } catch(e){ setError(e.message); }
    setLoading(false);
  },[]);

  useEffect(()=>{ load(); },[load]);

  const filtered = !data?[]:filter==="all"?data:data.filter(d=>d.importance===filter);
  const beatColor = b => b===true?ACCENT:b===false?HAWK_C:DIM;
  const flagFor = c => c==="Germany"?"🇩🇪":c==="France"?"🇫🇷":c==="Italy"?"🇮🇹":c==="Spain"?"🇪🇸":"🇪🇺";

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18, flexWrap:"wrap", gap:10 }}>
        <div>
          <div style={{ fontSize:11, letterSpacing:3, color:DIM }}>EUROZONE ECONOMIC RELEASES</div>
          <div style={{ fontSize:13, color:"#E8F4FF", marginTop:3 }}>March – April 2025 · AI Live Search</div>
        </div>
        <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
          {["all","critical","high","medium"].map(f=>(
            <button key={f} onClick={()=>setFilter(f)} style={{ background:filter===f?`${ACCENT}20`:"rgba(255,255,255,0.04)", border:`1px solid ${filter===f?ACCENT+"60":"rgba(255,255,255,0.1)"}`, borderRadius:4, padding:"5px 12px", fontFamily:"inherit", fontSize:10, letterSpacing:1, textTransform:"uppercase", color:filter===f?ACCENT:DIM, cursor:"pointer" }}>{f}</button>
          ))}
          <button onClick={load} style={{ background:"rgba(0,255,178,0.08)", border:`1px solid ${ACCENT}40`, borderRadius:4, padding:"5px 14px", fontFamily:"inherit", fontSize:10, letterSpacing:1, color:ACCENT, cursor:"pointer" }}>↻ REFRESH</button>
        </div>
      </div>
      {loading && <><div style={{fontSize:11,color:DIM,marginBottom:10}}>Searching live data...</div><Skeleton rows={8}/></>}
      {error && <div style={{ color:HAWK_C, fontSize:11, padding:12, background:"rgba(255,77,109,0.08)", borderRadius:6, border:"1px solid rgba(255,77,109,0.2)", wordBreak:"break-word" }}>Error: {error}</div>}
      {!loading&&!error&&filtered.length>0&&(
        <>
          <div style={{ display:"grid", gridTemplateColumns:"90px 75px 24px 1fr 80px 80px 80px 90px", gap:"0 10px", padding:"6px 14px", fontSize:9, letterSpacing:2, color:"rgba(180,210,220,0.3)", textTransform:"uppercase", borderBottom:"1px solid rgba(255,255,255,0.06)", marginBottom:6 }}>
            <span>Date</span><span>Time</span><span></span><span>Event</span><span style={{textAlign:"center"}}>Actual</span><span style={{textAlign:"center"}}>Forecast</span><span style={{textAlign:"center"}}>Previous</span><span style={{textAlign:"center"}}>Importance</span>
          </div>
          <div style={{ display:"flex", flexDirection:"column", gap:5 }}>
            {filtered.map((r,i)=>(
              <div key={i} style={{ display:"grid", gridTemplateColumns:"90px 75px 24px 1fr 80px 80px 80px 90px", gap:"0 10px", alignItems:"center", padding:"11px 14px", borderRadius:5, background:r.importance==="critical"?"rgba(255,59,92,0.06)":"rgba(255,255,255,0.025)", border:`1px solid ${r.importance==="critical"?"rgba(255,59,92,0.22)":"rgba(255,255,255,0.06)"}` }}>
                <span style={{ fontSize:11, color:DIM }}>{r.date}</span>
                <span style={{ fontSize:10, color:"rgba(180,210,220,0.35)" }}>{r.time}</span>
                <span style={{ fontSize:14 }}>{flagFor(r.country)}</span>
                <span style={{ fontSize:12, color:"#E8F4FF" }}>{r.event}</span>
                <span style={{ fontSize:12, textAlign:"center", fontWeight:700, color:beatColor(r.beat) }}>{r.actual||"—"}</span>
                <span style={{ fontSize:11, textAlign:"center", color:DIM }}>{r.forecast||"—"}</span>
                <span style={{ fontSize:11, textAlign:"center", color:"rgba(180,210,220,0.3)" }}>{r.previous||"—"}</span>
                <div style={{ display:"flex", justifyContent:"center" }}><ImpBadge level={r.importance}/></div>
              </div>
            ))}
          </div>
        </>
      )}
      {!loading&&!error&&filtered.length===0&&data&&<div style={{color:DIM,fontSize:12,padding:20}}>No events match filter.</div>}
    </div>
  );
}

function MembersSection() {
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(null);
  const [selected,setSelected]=useState(null);
  const [detail,setDetail]=useState("");
  const [detailLoading,setDetailLoading]=useState(false);

  const load = useCallback(async()=>{
    setLoading(true);setError(null);setData(null);
    try {
      const raw = await askClaude(
        `You are an ECB analyst. Return ONLY valid JSON array. No markdown, no explanation. Each item: {"name":"string","role":"string","country":"string","flag":"emoji","stance":"hawk|dove|neutral","stanceReason":"1 sentence","lastSpeech":"MMM YYYY"}`,
        `Search for current ECB Governing Council members as of early 2025. Include Lagarde, de Guindos, Lane, Schnabel, Cipollone, Elderson plus NCB governors Nagel, Villeroy, Knot, Holzmann, Wunsch, Kazaks, Simkus, Vujcic, Stournaras, Centeno, Makhlouf, Muller. Classify hawk/dove/neutral based on 2024-2025 statements. Return JSON array.`
      );
      const parsed = parseJSON(raw,[]);
      if(parsed.length) setData(parsed); else setError("Parse error: "+raw.slice(0,300));
    } catch(e){ setError(e.message); }
    setLoading(false);
  },[]);

  useEffect(()=>{ load(); },[load]);

  const loadDetail = async(member)=>{
    setSelected(member); setDetail(""); setDetailLoading(true);
    try {
      const text = await askClaude(
        `You are an ECB monetary policy analyst. Be concise, 3-4 short paragraphs, no markdown headers.`,
        `Search for the latest views and speeches by ${member.name} (ECB ${member.role}) in 2025. What are their current positions on inflation, rate path, neutral rate, and economic risks?`
      );
      setDetail(text);
    } catch(e){ setDetail("Error: "+e.message); }
    setDetailLoading(false);
  };

  const hawks    = (data||[]).filter(m=>m.stance==="hawk");
  const doves    = (data||[]).filter(m=>m.stance==="dove");
  const neutrals = (data||[]).filter(m=>m.stance==="neutral");

  const renderGroup = (members, stance) => {
    const c = stance==="hawk"?HAWK_C:stance==="dove"?DOVE_C:NEUT_C;
    const label = stance==="hawk"?"HAWKS":stance==="dove"?"DOVES":"NEUTRAL";
    if(!members.length) return null;
    return (
      <div style={{ marginBottom:18 }}>
        <div style={{ fontSize:10, letterSpacing:3, color:c, padding:"7px 12px", marginBottom:10, borderLeft:`3px solid ${c}`, background:`${c}10`, display:"flex", justifyContent:"space-between" }}>
          <span>{label}</span><span style={{opacity:0.7}}>{members.length}</span>
        </div>
        {members.map(m=>(
          <div key={m.name} onClick={()=>loadDetail(m)} style={{ padding:"12px 14px", borderRadius:5, marginBottom:6, cursor:"pointer", background:selected?.name===m.name?`${c}12`:"rgba(255,255,255,0.025)", border:`1px solid ${selected?.name===m.name?c+"40":"rgba(255,255,255,0.06)"}`, transition:"all 0.15s" }}>
            <div style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
              <span style={{ fontSize:20, lineHeight:1 }}>{m.flag}</span>
              <div style={{ flex:1 }}>
                <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap", marginBottom:3 }}>
                  <span style={{ fontSize:12, color:"#E8F4FF", fontWeight:700 }}>{m.name}</span>
                  <StanceBadge stance={m.stance}/>
                </div>
                <div style={{ fontSize:10, color:DIM, marginBottom:3 }}>{m.role} · {m.country}</div>
                {m.stanceReason&&<div style={{ fontSize:10, color:"rgba(180,210,220,0.55)", lineHeight:1.5, fontStyle:"italic" }}>{m.stanceReason}</div>}
              </div>
              <span style={{ fontSize:9, color:"rgba(180,210,220,0.3)", whiteSpace:"nowrap" }}>{m.lastSpeech}</span>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18 }}>
        <div>
          <div style={{ fontSize:11, letterSpacing:3, color:DIM }}>ECB GOVERNING COUNCIL</div>
          <div style={{ fontSize:13, color:"#E8F4FF", marginTop:3 }}>Hawk / Dove Tracker · Click member for AI deep-dive</div>
        </div>
        <button onClick={load} style={{ background:"rgba(0,255,178,0.08)", border:`1px solid ${ACCENT}40`, borderRadius:4, padding:"5px 14px", fontFamily:"inherit", fontSize:10, letterSpacing:1, color:ACCENT, cursor:"pointer" }}>↻ REFRESH</button>
      </div>
      {loading&&<><div style={{fontSize:11,color:DIM,marginBottom:10}}>Searching council members...</div><Skeleton rows={7}/></>}
      {error&&<div style={{ color:HAWK_C, fontSize:11, padding:12, background:"rgba(255,77,109,0.08)", borderRadius:6 }}>Error: {error}</div>}
      {!loading&&data&&(
        <div style={{ display:"grid", gridTemplateColumns:selected?"1fr 1fr":"1fr 1fr 1fr", gap:20 }}>
          <div>{renderGroup(hawks,"hawk")}</div>
          <div>{renderGroup(neutrals,"neutral")}{renderGroup(doves,"dove")}</div>
          {selected&&(
            <div style={{ background:"rgba(255,255,255,0.03)", border:`1px solid ${ACCENT}25`, borderRadius:7, padding:18 }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:14 }}>
                <div>
                  <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:6 }}>
                    <span style={{ fontSize:22 }}>{selected.flag}</span>
                    <span style={{ fontSize:14, color:"#E8F4FF", fontWeight:700 }}>{selected.name}</span>
                  </div>
                  <StanceBadge stance={selected.stance}/>
                </div>
                <button onClick={()=>setSelected(null)} style={{ background:"none", border:"1px solid rgba(255,255,255,0.12)", borderRadius:4, color:DIM, cursor:"pointer", fontFamily:"inherit", fontSize:11, padding:"3px 10px" }}>✕</button>
              </div>
              <div style={{ fontSize:9, letterSpacing:2, color:DIM, marginBottom:10 }}>AI ANALYSIS · LIVE SEARCH</div>
              {detailLoading?<Skeleton rows={4}/>:<div style={{ fontSize:11, color:"rgba(200,220,235,0.8)", lineHeight:1.9, whiteSpace:"pre-wrap" }}>{detail}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MeetingsSection() {
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(null);
  const [expanded,setExpanded]=useState(0);

  const load = useCallback(async()=>{
    setLoading(true);setError(null);setData(null);
    try {
      const raw = await askClaude(
        `You are an ECB monetary policy analyst. Return ONLY valid JSON array. No markdown, no explanation. Each item: {"date":"string","decision":"string","rateBefore":"string","rateAfter":"string","type":"cut|hike|hold","vote":"string","keyStatement":"2-3 sentences","inflationAssessment":"1-2 sentences","growthAssessment":"1-2 sentences","forwardGuidance":"1-2 sentences","pressConferenceHighlights":"2-3 sentences","marketReaction":"1 sentence","nextMeetingSignal":"1 sentence"}`,
        `Search for ECB Governing Council meetings from January 2025 and March 2025. Include official policy statements, rate decisions, Lagarde press conference highlights. Return JSON array of 2 items, most recent first.`
      );
      const parsed = parseJSON(raw,[]);
      if(parsed.length) setData(parsed); else setError("Parse error: "+raw.slice(0,300));
    } catch(e){ setError(e.message); }
    setLoading(false);
  },[]);

  useEffect(()=>{ load(); },[load]);

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18 }}>
        <div>
          <div style={{ fontSize:11, letterSpacing:3, color:DIM }}>ECB MONETARY POLICY MEETINGS</div>
          <div style={{ fontSize:13, color:"#E8F4FF", marginTop:3 }}>Last 2 Decisions · Statement & Press Conference</div>
        </div>
        <button onClick={load} style={{ background:"rgba(0,255,178,0.08)", border:`1px solid ${ACCENT}40`, borderRadius:4, padding:"5px 14px", fontFamily:"inherit", fontSize:10, letterSpacing:1, color:ACCENT, cursor:"pointer" }}>↻ REFRESH</button>
      </div>
      {loading&&<><div style={{fontSize:11,color:DIM,marginBottom:10}}>Fetching meeting statements...</div><Skeleton rows={6}/></>}
      {error&&<div style={{ color:HAWK_C, fontSize:11, padding:12, background:"rgba(255,77,109,0.08)", borderRadius:6 }}>Error: {error}</div>}
      {!loading&&data&&(
        <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
          {data.map((m,i)=>(
            <div key={i} style={{ background:"rgba(255,255,255,0.025)", border:"1px solid rgba(0,255,178,0.15)", borderRadius:8, overflow:"hidden" }}>
              <div onClick={()=>setExpanded(expanded===i?null:i)} style={{ background:"rgba(0,255,178,0.06)", padding:"16px 20px", display:"flex", justifyContent:"space-between", alignItems:"center", borderBottom:expanded===i?"1px solid rgba(0,255,178,0.12)":"none", cursor:"pointer", flexWrap:"wrap", gap:8 }}>
                <div style={{ display:"flex", gap:16, alignItems:"center", flexWrap:"wrap" }}>
                  <span style={{ fontSize:14, color:"#E8F4FF", fontWeight:700 }}>ECB · {m.date}</span>
                  <span style={{ fontSize:10, padding:"3px 12px", borderRadius:3, letterSpacing:1, background:m.type==="cut"?`${DOVE_C}18`:m.type==="hike"?`${HAWK_C}18`:"rgba(255,255,255,0.08)", color:m.type==="cut"?DOVE_C:m.type==="hike"?HAWK_C:NEUT_C, border:`1px solid ${m.type==="cut"?DOVE_C:m.type==="hike"?HAWK_C:NEUT_C}40`, textTransform:"uppercase" }}>{m.decision}</span>
                  <span style={{ fontSize:10, color:DIM }}>{m.rateBefore} → <span style={{ color:ACCENT, fontWeight:700 }}>{m.rateAfter}</span></span>
                </div>
                <div style={{ display:"flex", gap:16, alignItems:"center" }}>
                  <span style={{ fontSize:10, color:DIM }}>Vote: {m.vote}</span>
                  <span style={{ color:ACCENT, fontSize:14 }}>{expanded===i?"▲":"▼"}</span>
                </div>
              </div>
              {expanded===i&&(
                <div style={{ padding:"20px", display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
                  <div>
                    <Row label="OFFICIAL STATEMENT"    content={m.keyStatement}              accent={ACCENT}/>
                    <Row label="INFLATION ASSESSMENT"  content={m.inflationAssessment}        accent={HAWK_C}/>
                    <Row label="GROWTH ASSESSMENT"     content={m.growthAssessment}           accent={DOVE_C}/>
                    <Row label="FORWARD GUIDANCE"      content={m.forwardGuidance}            accent={NEUT_C}/>
                  </div>
                  <div>
                    <Row label="LAGARDE PRESS CONFERENCE"  content={m.pressConferenceHighlights} accent={ACCENT}/>
                    <Row label="MARKET REACTION"           content={m.marketReaction}            accent={NEUT_C}/>
                    <Row label="SIGNAL FOR NEXT MEETING"   content={m.nextMeetingSignal}         accent={DOVE_C}/>
                  </div>
                </div>
              )}
            </div>
          ))}
          <div style={{ background:"rgba(255,59,92,0.04)", border:"1px dashed rgba(255,59,92,0.25)", borderRadius:8, padding:"18px 20px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <div>
              <div style={{ fontSize:9, letterSpacing:3, color:"rgba(255,59,92,0.7)", marginBottom:6 }}>NEXT GOVERNING COUNCIL MEETING</div>
              <div style={{ fontSize:18, color:"#E8F4FF", fontWeight:700 }}>April 17, 2025</div>
              <div style={{ fontSize:11, color:DIM, marginTop:5 }}>OIS markets pricing ~85% probability of 25bps cut → 2.25%</div>
            </div>
            <div style={{ textAlign:"right" }}>
              <div style={{ fontSize:36, color:"#FF3B5C", fontWeight:700 }}>33</div>
              <div style={{ fontSize:9, letterSpacing:2, color:DIM }}>DAYS AWAY</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PolicySection() {
  const [data,setData]=useState(null);
  const [outlook,setOutlook]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(null);
  const canvasRef=useRef(null);

  const load = useCallback(async()=>{
    setLoading(true);setError(null);setData(null);setOutlook(null);
    try {
      const [raw1,raw2] = await Promise.all([
        askClaude(
          `Return ONLY valid JSON array. No markdown. Each item: {"date":"string","rate":number,"type":"cut|hike|hold","label":"string","projected":false}`,
          `Search for all ECB deposit rate decisions from September 2023 through March 2025, plus market-implied projected cuts for April, June, September 2025. Return JSON array chronologically. Set projected:true for future/implied dates.`
        ),
        askClaude(
          `You are an ECB analyst. Be concise, 3-4 short paragraphs, plain text no headers.`,
          `Search for the current ECB monetary policy outlook for 2025. Cover: (1) consensus terminal rate, (2) key risks to easing path, (3) market vs ECB divergence, (4) Q4 2025 rate forecasts from major banks.`
        )
      ]);
      const parsed = parseJSON(raw1,[]);
      if(parsed.length) setData(parsed); else setError("Timeline parse error: "+raw1.slice(0,200));
      setOutlook(raw2);
    } catch(e){ setError(e.message); }
    setLoading(false);
  },[]);

  useEffect(()=>{ load(); },[load]);

  useEffect(()=>{
    if(!data||!canvasRef.current) return;
    const canvas=canvasRef.current;
    const dpr=window.devicePixelRatio||1;
    const rect=canvas.getBoundingClientRect();
    canvas.width=rect.width*dpr; canvas.height=rect.height*dpr;
    const ctx=canvas.getContext("2d");
    ctx.scale(dpr,dpr);
    const W=rect.width,H=rect.height;
    const rates=data.map(d=>d.rate);
    const minR=Math.min(...rates)-0.3, maxR=Math.max(...rates)+0.3;
    const padL=52,padR=24,padT=20,padB=44;
    const w=W-padL-padR, h=H-padT-padB;
    const n=data.length;
    ctx.clearRect(0,0,W,H);
    [2.0,2.5,3.0,3.5,4.0,4.5].forEach(r=>{
      if(r<minR||r>maxR) return;
      const y=padT+h-((r-minR)/(maxR-minR))*h;
      ctx.strokeStyle="rgba(0,255,178,0.06)"; ctx.lineWidth=1;
      ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(W-padR,y); ctx.stroke();
      ctx.fillStyle="rgba(180,210,220,0.3)"; ctx.font="10px monospace";
      ctx.fillText(r.toFixed(2)+"%",2,y+4);
    });
    const solidData=data.filter(d=>!d.projected);
    if(solidData.length>1){
      ctx.beginPath();
      solidData.forEach((d,i)=>{
        const x=padL+(data.indexOf(d)/(n-1))*w;
        const y=padT+h-((d.rate-minR)/(maxR-minR))*h;
        i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      });
      const li=data.indexOf(solidData[solidData.length-1]);
      ctx.lineTo(padL+(li/(n-1))*w,padT+h); ctx.lineTo(padL,padT+h); ctx.closePath();
      const g=ctx.createLinearGradient(0,padT,0,padT+h);
      g.addColorStop(0,"rgba(0,255,178,0.15)"); g.addColorStop(1,"rgba(0,255,178,0.01)");
      ctx.fillStyle=g; ctx.fill();
    }
    ctx.beginPath(); ctx.strokeStyle=ACCENT; ctx.lineWidth=2.5;
    solidData.forEach((d,i)=>{
      const x=padL+(data.indexOf(d)/(n-1))*w;
      const y=padT+h-((d.rate-minR)/(maxR-minR))*h;
      i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
    });
    ctx.stroke();
    const projStart=data.indexOf(solidData[solidData.length-1]);
    if(data.some(d=>d.projected)){
      ctx.beginPath(); ctx.setLineDash([5,4]); ctx.strokeStyle=NEUT_C; ctx.lineWidth=2;
      data.slice(projStart).forEach((d,i)=>{
        const x=padL+((projStart+i)/(n-1))*w;
        const y=padT+h-((d.rate-minR)/(maxR-minR))*h;
        i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    data.forEach((d,i)=>{
      const x=padL+(i/(n-1))*w;
      const y=padT+h-((d.rate-minR)/(maxR-minR))*h;
      const c=d.projected?NEUT_C:d.type==="cut"?DOVE_C:d.type==="hike"?HAWK_C:ACCENT;
      ctx.beginPath(); ctx.arc(x,y,5,0,Math.PI*2);
      ctx.fillStyle=c; ctx.fill();
      ctx.strokeStyle="#040D17"; ctx.lineWidth=1.5; ctx.stroke();
    });
    ctx.fillStyle="rgba(180,210,220,0.35)"; ctx.font="9px monospace";
    data.forEach((d,i)=>{
      if(i%2!==0&&i!==n-1) return;
      const x=padL+(i/(n-1))*w;
      ctx.save(); ctx.translate(x,H-6); ctx.rotate(-0.4);
      ctx.fillText(d.date,-16,0); ctx.restore();
    });
  },[data]);

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18, flexWrap:"wrap", gap:10 }}>
        <div>
          <div style={{ fontSize:11, letterSpacing:3, color:DIM }}>ECB DEPOSIT FACILITY RATE</div>
          <div style={{ fontSize:13, color:"#E8F4FF", marginTop:3 }}>Policy Decision Timeline · Historical + Market-Implied</div>
        </div>
        <div style={{ display:"flex", gap:16, fontSize:10, alignItems:"center", flexWrap:"wrap" }}>
          <span style={{color:ACCENT}}>── Actual</span>
          <span style={{color:NEUT_C}}>- - Projected</span>
          <span style={{color:DOVE_C}}>● Cut</span>
          <span style={{color:HAWK_C}}>● Hike</span>
          <button onClick={load} style={{ background:"rgba(0,255,178,0.08)", border:`1px solid ${ACCENT}40`, borderRadius:4, padding:"5px 14px", fontFamily:"inherit", fontSize:10, letterSpacing:1, color:ACCENT, cursor:"pointer" }}>↻ REFRESH</button>
        </div>
      </div>
      {loading&&<><div style={{fontSize:11,color:DIM,marginBottom:10}}>Fetching rate history...</div><Skeleton rows={3}/></>}
      {error&&<div style={{ color:HAWK_C, fontSize:11, padding:12, background:"rgba(255,77,109,0.08)", borderRadius:6 }}>Error: {error}</div>}
      {!loading&&data&&(
        <>
          <div style={{ background:"rgba(255,255,255,0.025)", border:"1px solid rgba(0,255,178,0.12)", borderRadius:8, padding:"16px 16px 8px", marginBottom:20 }}>
            <canvas ref={canvasRef} style={{ width:"100%", height:220, display:"block" }}/>
          </div>
          <div style={{ marginBottom:20 }}>
            <div style={{ fontSize:9, letterSpacing:2, color:DIM, marginBottom:10 }}>DECISION LOG</div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
              {data.map((d,i)=>(
                <div key={i} style={{ padding:"8px 14px", borderRadius:5, background:d.projected?"rgba(252,211,77,0.07)":"rgba(255,255,255,0.03)", border:`1px solid ${d.projected?NEUT_C+"30":"rgba(255,255,255,0.08)"}`, minWidth:100 }}>
                  <div style={{ fontSize:9, color:DIM, marginBottom:3 }}>{d.date}{d.projected?" †":""}</div>
                  <div style={{ fontSize:14, color:d.type==="cut"?DOVE_C:d.type==="hike"?HAWK_C:ACCENT, fontWeight:700 }}>{d.rate?.toFixed(2)}%</div>
                  <div style={{ fontSize:9, color:DIM, marginTop:2 }}>{d.label||d.type?.toUpperCase()}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize:9, color:"rgba(180,210,220,0.25)", marginTop:6 }}>† Market-implied projection</div>
          </div>
          {outlook&&(
            <div style={{ background:"rgba(255,255,255,0.025)", border:`1px solid rgba(0,255,178,0.15)`, borderRadius:8, padding:20 }}>
              <div style={{ fontSize:9, letterSpacing:2, color:DIM, marginBottom:12 }}>2025 MONETARY POLICY OUTLOOK · AI ANALYSIS</div>
              <div style={{ fontSize:12, color:"rgba(200,220,235,0.82)", lineHeight:1.9, whiteSpace:"pre-wrap" }}>{outlook}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function App() {
  const [tab,setTab]=useState("calendar");
  const [clock,setClock]=useState(new Date());

  useEffect(()=>{
    const t=setInterval(()=>setClock(new Date()),1000);
    return ()=>clearInterval(t);
  },[]);

  return (
    <div style={{ fontFamily:"'IBM Plex Mono','Courier New',monospace", background:"#040D17", color:"#C8D8E8", minHeight:"100vh" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        ::-webkit-scrollbar{width:5px;background:transparent;}
        ::-webkit-scrollbar-thumb{background:rgba(0,255,178,0.15);border-radius:3px;}
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0.2}}
        @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        button:hover{filter:brightness(1.2);}
      `}</style>
      <div style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none", backgroundImage:`linear-gradient(rgba(0,255,178,0.022) 1px,transparent 1px),linear-gradient(90deg,rgba(0,255,178,0.022) 1px,transparent 1px)`, backgroundSize:"48px 48px" }}/>
      <div style={{ position:"relative", zIndex:10, background:"rgba(4,13,23,0.98)", borderBottom:"1px solid rgba(0,255,178,0.18)", padding:"0 24px", display:"flex", alignItems:"stretch", justifyContent:"space-between", height:58 }}>
        <div style={{ display:"flex", alignItems:"center", gap:14 }}>
          <div style={{ background:`linear-gradient(135deg,${ACCENT},#0099FF)`, borderRadius:5, padding:"5px 11px", fontSize:13, fontWeight:700, letterSpacing:2, color:"#030B14" }}>ECB</div>
          <div>
            <div style={{ fontSize:12, fontWeight:700, color:"#E8F4FF", letterSpacing:2 }}>POLICY INTELLIGENCE TERMINAL</div>
            <div style={{ fontSize:9, color:DIM, letterSpacing:2 }}>EUROPEAN CENTRAL BANK · AI-POWERED</div>
          </div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:24 }}>
          {[{label:"DEPOSIT RATE",val:"2.50%",color:ACCENT},{label:"MRO RATE",val:"2.65%",color:"#E8F4FF"},{label:"NEXT MEETING",val:"APR 17",color:NEUT_C}].map(s=>(
            <div key={s.label} style={{ textAlign:"right" }}>
              <div style={{ fontSize:16, fontWeight:700, color:s.color }}>{s.val}</div>
              <div style={{ fontSize:8, color:DIM, letterSpacing:2 }}>{s.label}</div>
            </div>
          ))}
          <div style={{ textAlign:"right", borderLeft:"1px solid rgba(255,255,255,0.08)", paddingLeft:18 }}>
            <div style={{ fontSize:10, color:DIM }}><LiveDot/>{clock.toUTCString().slice(0,25)}</div>
            <div style={{ fontSize:9, color:"rgba(180,210,220,0.3)", letterSpacing:1 }}>FRANKFURT UTC+1</div>
          </div>
        </div>
      </div>
      <div style={{ position:"relative", zIndex:9, background:`${ACCENT}0C`, borderBottom:"1px solid rgba(0,255,178,0.1)", padding:"5px 24px", display:"flex", gap:28, overflowX:"auto", fontSize:10, letterSpacing:1 }}>
        {[{k:"EA CPI Feb",v:"2.3%",d:"▼"},{k:"Core CPI",v:"2.6%",d:"▼"},{k:"EA GDP Q4",v:"0.1% QoQ",d:"►"},{k:"Unemployment",v:"6.2%",d:"▼"},{k:"EUR/USD",v:"1.0875",d:"▲"},{k:"BTP-Bund",v:"112bps",d:"▼"},{k:"1Y OIS EUR",v:"2.08%",d:"►"}].map(t=>(
          <span key={t.k} style={{ whiteSpace:"nowrap", color:DIM }}>
            {t.k} <span style={{color:"#E8F4FF"}}>{t.v}</span>
            <span style={{ color:t.d==="▼"?DOVE_C:t.d==="▲"?HAWK_C:DIM, marginLeft:4 }}>{t.d}</span>
          </span>
        ))}
      </div>
      <div style={{ position:"relative", zIndex:9, background:"rgba(4,13,23,0.95)", borderBottom:"1px solid rgba(0,255,178,0.1)", display:"flex", padding:"0 24px", overflowX:"auto" }}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)} style={{ background:"none", border:"none", cursor:"pointer", padding:"14px 20px 13px", fontFamily:"inherit", fontSize:10, letterSpacing:2, textTransform:"uppercase", color:tab===t.id?ACCENT:DIM, borderBottom:`2px solid ${tab===t.id?ACCENT:"transparent"}`, transition:"all 0.2s", display:"flex", gap:6, alignItems:"center", whiteSpace:"nowrap" }}>
            <span style={{fontSize:13}}>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>
      <div key={tab} style={{ position:"relative", zIndex:1, padding:"24px 24px 48px", animation:"fadeIn 0.3s ease" }}>
        {tab==="calendar" && <CalendarSection/>}
        {tab==="members"  && <MembersSection/>}
        {tab==="meetings" && <MeetingsSection/>}
        {tab==="policy"   && <PolicySection/>}
      </div>
    </div>
  );
}
