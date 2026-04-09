import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

const SERVER = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const socket = io(SERVER, { autoConnect: false });

const COLS = 'ABCDEFGHI';
const A = '#5b4fff';

const GAME_MODES = [
  { id:'normal',   icon:'⊞', label:'normal',   desc:"Race for points. Combos multiply your score." },
  { id:'timed',    icon:'⏱', label:'timed',     desc:"Input every 10 seconds or you're eliminated." },
  { id:'pictures', icon:'🖼', label:'pictures',  desc:"Sudoku with images instead of numbers." },
  { id:'sabotage', icon:'💥', label:'sabotage',  desc:"Earn cards to disrupt opponents." },
  { id:'blind',    icon:'👁', label:'blind',     desc:"Numbers vanish after 3 seconds." },
  { id:'coop',     icon:'🤝', label:'co-op',     desc:"Work together against the clock." },
];
const DIFFS = ['easy','medium','hard','expert'];

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; -webkit-tap-highlight-color:transparent; }
  html, body { background:#fff; }
  input { outline:none; border:none; background:transparent; font-family:inherit; }
  button { cursor:pointer; border:none; background:none; font-family:inherit; }
  .fade { animation:fadeIn .25s ease; }
  @keyframes fadeIn { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
  .announce {
    position:fixed; top:60px; left:50%; transform:translateX(-50%);
    background:#111; color:#fff; padding:9px 20px;
    border-radius:100px; font-size:13px; font-weight:600;
    z-index:400; white-space:nowrap; pointer-events:none;
    animation:annPop .2s cubic-bezier(.34,1.56,.64,1);
  }
  @keyframes annPop {
    from{opacity:0;transform:translateX(-50%) translateY(-6px) scale(.95)}
    to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}
  }
  .game-over-overlay {
    position:fixed; inset:0; z-index:500;
    display:flex; align-items:center; justify-content:center;
    background:rgba(0,0,0,.55);
    backdrop-filter:blur(6px);
    -webkit-backdrop-filter:blur(6px);
    animation:overlayIn .35s ease;
  }
  @keyframes overlayIn { from{opacity:0} to{opacity:1} }
  .game-over-card {
    background:#fff; border-radius:28px; padding:40px 36px;
    text-align:center; max-width:320px; width:90%;
    box-shadow:0 24px 80px rgba(0,0,0,.25);
    animation:cardPop .4s cubic-bezier(.34,1.3,.64,1);
  }
  @keyframes cardPop {
    from{opacity:0;transform:scale(.85) translateY(20px)}
    to{opacity:1;transform:scale(1) translateY(0)}
  }
  .tap { transition:opacity .1s, transform .12s; }
  .tap:active { opacity:.75; transform:scale(.97); }
  .opt:hover { background:#f5f5f5; }
  .opt:active { background:#efefef; }
  .cell-hover:hover { background:#f0eeff !important; }
  ::-webkit-scrollbar { width:0; }
`;

// ── Fireworks canvas ───────────────────────────────────────────────────────
function Fireworks() {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    const ctx    = canvas.getContext('2d');
    const W = canvas.width  = window.innerWidth;
    const H = canvas.height = window.innerHeight;
    const colors = ['#5b4fff','#ff6b6b','#ffd200','#34c759','#ff9f0a','#bf5af2','#4facfe','#f093fb'];

    // Launch several bursts from different x positions
    const bursts = [W*.25, W*.5, W*.75].map(bx => ({
      x: bx, y: H,
      particles: Array.from({length:60}, () => {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 10 + 4;
        return {
          x:bx, y:H,
          vx: Math.cos(angle)*speed,
          vy: Math.sin(angle)*speed - 14 - Math.random()*4,
          color: colors[Math.floor(Math.random()*colors.length)],
          size: Math.random()*7+3,
          alpha:1,
          rot: Math.random()*360,
          rotV: (Math.random()-.5)*12,
          rect: Math.random()>.4,
        };
      }),
    }));

    let raf;
    const tick = () => {
      ctx.clearRect(0,0,W,H);
      let alive = false;
      bursts.forEach(b => {
        b.particles.forEach(p => {
          p.x  += p.vx;
          p.y  += p.vy;
          p.vy += 0.28;
          p.vx *= 0.99;
          p.alpha -= 0.012;
          p.rot   += p.rotV;
          if (p.alpha <= 0) return;
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle   = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot * Math.PI/180);
          if (p.rect) ctx.fillRect(-p.size/2, -p.size/4, p.size, p.size/2);
          else { ctx.beginPath(); ctx.arc(0,0,p.size/2,0,Math.PI*2); ctx.fill(); }
          ctx.restore();
        });
      });
      if (alive) raf = requestAnimationFrame(tick);
    };
    // Stagger the bursts slightly
    setTimeout(tick, 0);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} style={{position:'fixed',inset:0,pointerEvents:'none',zIndex:600}}/>;
}

// ── Shared UI ──────────────────────────────────────────────────────────────
const HR = () => <div style={{height:1,background:'#f0f0f0',width:'100%'}}/>;
const SecLabel = ({children}) => (
  <p style={{fontSize:12,fontWeight:700,letterSpacing:.8,color:'#aaa',textTransform:'uppercase',marginBottom:12}}>{children}</p>
);
const Back = ({onClick}) => (
  <button onClick={onClick} className="tap" style={{color:A,fontSize:15,fontWeight:600,display:'flex',alignItems:'center',gap:4,marginBottom:32}}>
    <svg width="8" height="14" viewBox="0 0 8 14"><path d="M7 1L1 7l6 6" stroke={A} strokeWidth="2" strokeLinecap="round" fill="none"/></svg>
    back
  </button>
);
const PrimaryBtn = ({children,onClick,style}) => (
  <button className="tap" onClick={onClick} style={{width:'100%',background:'#111',color:'#fff',borderRadius:12,padding:16,fontSize:17,fontWeight:700,...style}}>{children}</button>
);
const GhostBtn = ({children,onClick}) => (
  <button className="tap" onClick={onClick} style={{width:'100%',color:A,fontSize:16,fontWeight:600,padding:'12px 0'}}>{children}</button>
);
const Page = ({children,centered}) => (
  <div className="fade" style={{minHeight:'100vh',background:'#fff',fontFamily:'Inter,-apple-system,sans-serif',color:'#111',...(centered?{display:'flex',alignItems:'center',justifyContent:'center'}:{})}}>
    <style>{GLOBAL_CSS}</style>
    {children}
  </div>
);
const ScrollPage = ({children}) => (
  <div style={{minHeight:'100vh',background:'#fff',fontFamily:'Inter,-apple-system,sans-serif',color:'#111',overflowY:'auto'}}>
    <style>{GLOBAL_CSS}</style>
    <div className="fade">{children}</div>
  </div>
);
const Inner = ({children,style}) => (
  <div style={{maxWidth:440,margin:'0 auto',padding:'52px 24px 64px',width:'100%',...style}}>{children}</div>
);

// ── App ────────────────────────────────────────────────────────────────────
export default function App() {
  const [screen,       setScreen]       = useState('welcome');
  const [myName,       setMyName]       = useState('');
  const [nameErr,      setNameErr]      = useState(false);
  const [diff,         setDiff]         = useState('medium');
  const [mode,         setMode]         = useState('normal');
  const [maxP,         setMaxP]         = useState(4);
  const [priv,         setPriv]         = useState(false);
  const [joinCode,     setJoinCode]     = useState('');
  const [roomCode,     setRoomCode]     = useState('');
  const [roomData,     setRoomData]     = useState(null);
  const [isHost,       setIsHost]       = useState(false);
  const [publicRooms,  setPublicRooms]  = useState([]);
  const [roomErr,      setRoomErr]      = useState('');
  const [puzzle,       setPuzzle]       = useState(null);
  const [fills,        setFills]        = useState({});
  const [wrongFills,   setWrongFills]   = useState({});
  const [sel,          setSel]          = useState(null);
  const [hoveredNum,   setHoveredNum]   = useState(null);
  const [players,      setPlayers]      = useState([]);
  const [myScore,      setMyScore]      = useState(0);
  const [myCombo,      setMyCombo]      = useState(0);
  const [feed,         setFeed]         = useState([]);
  const [ann,          setAnn]          = useState(null);
  const [timer,        setTimer]        = useState(10);
  const [gameResult,   setGameResult]   = useState(null); // { winner, players, iWon }
  const nameRef = useRef();

  const go  = s   => { setSel(null); setScreen(s); };
  const pop = msg => { setAnn(msg); setTimeout(() => setAnn(null), 2200); };

  // ── Socket ─────────────────────────────────────────────────────────────
  useEffect(() => {
    socket.connect();

    socket.on('room:created', ({code}) => { setRoomCode(code); setIsHost(true);  setRoomErr(''); go('waiting'); });
    socket.on('room:joined',  ({code}) => { setRoomCode(code); setIsHost(false); setRoomErr(''); go('waiting'); });
    socket.on('room:update',  data     => { setRoomData(data); setPlayers(data.players); });
    socket.on('room:error',   msg      => setRoomErr(msg));
    socket.on('rooms:list',   list     => setPublicRooms(list));

    socket.on('game:started', ({puzzle: p}) => {
      setPuzzle(p);
      setFills({});
      setWrongFills({});
      setSel(null);
      setMyScore(0);
      setMyCombo(0);
      setFeed([]);
      setTimer(10);
      setGameResult(null);
      go('game');
    });

    socket.on('game:move-result', ({playerId, name, row, col, value, correct, points, combo, players: updated}) => {
      const key = `${row}-${col}`;
      if (correct) {
        setFills(f => ({...f, [key]: value}));
        setWrongFills(f => { const n={...f}; delete n[key]; return n; });
      } else {
        setWrongFills(f => ({...f, [key]: value}));
      }
      setPlayers(updated);
      if (playerId === socket.id) {
        setMyScore(updated.find(p=>p.id===socket.id)?.score ?? 0);
        setMyCombo(combo);
        pop(correct
          ? `${COLS[col]}${row+1} ✓  +${points}${combo>1?`  ×${combo}`:''}`
          : `${COLS[col]}${row+1} ✗  −200`
        );
      }
      setFeed(f => [{name, cell:`${COLS[col]}${row+1}`, ok:correct}, ...f].slice(0,10));
    });

    socket.on('game:finished', ({winner, players: finalPlayers}) => {
      const iWon = winner.id === socket.id;
      setGameResult({winner, players: finalPlayers, iWon});
      setPlayers(finalPlayers);
      // Navigate to results after the overlay has been shown
      setTimeout(() => {
        setGameResult(r => r ? {...r, transitioning:true} : r);
        setTimeout(() => go('results'), 600);
      }, 4000);
    });

    return () => socket.disconnect();
  }, []);

  // ── Timed countdown ────────────────────────────────────────────────────
  useEffect(() => {
    if (screen!=='game' || roomData?.gameMode!=='timed') return;
    const t = setInterval(()=>setTimer(v=>v>0?v-1:10),1000);
    return () => clearInterval(t);
  }, [screen, roomData?.gameMode]);

  // ── Keyboard input ─────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = e => {
      if (!sel||!puzzle) return;
      const num=parseInt(e.key);
      if (num>=1&&num<=9) handleNumpad(num);
      if (e.key==='Escape') setSel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, puzzle, fills]);

  // ── Actions ────────────────────────────────────────────────────────────
  const enterName      = () => { if(!myName.trim()){setNameErr(true);nameRef.current?.focus();return;} setNameErr(false);go('hub'); };
  const handleCreate   = () => socket.emit('room:create', {name:myName, gameMode:mode, difficulty:diff, maxPlayers:maxP, isPrivate:priv});
  const handleJoin     = code => { const c=(code||joinCode).toUpperCase().trim(); if(!c)return; setRoomErr(''); socket.emit('room:join',{code:c,name:myName}); };
  const handleStart    = () => socket.emit('game:start');
  const loadRooms      = () => socket.emit('rooms:list');
  const handleCellClick = (r,c) => { if(!puzzle)return; setSel(`${r}-${c}`); };
  const handleNumpad    = num => {
    if (!sel||!puzzle) return;
    const [r,c] = sel.split('-').map(Number);
    if (puzzle[r][c]!==0 || fills[`${r}-${c}`]) return;
    socket.emit('game:move', {row:r, col:c, value:num});
  };

  // ── WELCOME ──────────────────────────────────────────────────────────────
  if (screen==='welcome') return (
    <Page>
      <div style={{display:'flex',flexDirection:'column',minHeight:'100vh'}}>
        <div style={{padding:'60px 24px 40px'}}>
          <p style={{fontSize:13,color:'#aaa',fontWeight:500,letterSpacing:.5,marginBottom:12}}>SUDOKU ARENA</p>
          <h1 style={{fontSize:52,fontWeight:900,letterSpacing:-2,lineHeight:1}}>compete.</h1>
          <h1 style={{fontSize:52,fontWeight:900,letterSpacing:-2,lineHeight:1,color:A,marginBottom:14}}>dominate.</h1>
          <p style={{fontSize:16,color:'#888',lineHeight:1.5}}>Multiplayer sudoku.<br/>Race your friends for the high score.</p>
        </div>
        <div style={{flex:1,display:'flex',flexDirection:'column',justifyContent:'center',padding:'0 24px 48px'}}>
          <div style={{borderBottom:`2px solid ${nameErr?'#ff3b30':'#111'}`,paddingBottom:10,marginBottom:nameErr?6:28}}>
            <input ref={nameRef} style={{width:'100%',fontSize:20,fontWeight:600,color:'#111'}} placeholder="your name" value={myName} onChange={e=>{setMyName(e.target.value);setNameErr(false);}} onKeyDown={e=>e.key==='Enter'&&enterName()} maxLength={20} autoFocus/>
          </div>
          {nameErr&&<p style={{color:'#ff3b30',fontSize:13,marginBottom:20}}>enter a name to continue</p>}
          <PrimaryBtn onClick={enterName}>let's play →</PrimaryBtn>
        </div>
      </div>
    </Page>
  );

  // ── HUB ──────────────────────────────────────────────────────────────────
  if (screen==='hub') return (
    <Page centered>
      <Inner>
        <p style={{fontSize:13,color:'#aaa',fontWeight:500,letterSpacing:.5,marginBottom:12}}>SUDOKU ARENA</p>
        <h1 style={{fontSize:42,fontWeight:900,letterSpacing:-1.5,lineHeight:1.1,marginBottom:4}}>hey,</h1>
        <h1 style={{fontSize:42,fontWeight:900,letterSpacing:-1.5,lineHeight:1.1,color:A,marginBottom:36}}>{myName}.</h1>
        <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden'}}>
          {[
            {label:'host a game', sub:'create your own lobby', icon:'⊞', dest:'host'},
            {label:'join a game', sub:'browse or enter a code',icon:'→', dest:'join'},
          ].map((item,i,arr)=>(
            <div key={item.dest}>
              <div className="opt tap" onClick={()=>go(item.dest)} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'18px 20px',cursor:'pointer'}}>
                <div style={{display:'flex',alignItems:'center',gap:14}}>
                  <span style={{fontSize:20,width:28,textAlign:'center'}}>{item.icon}</span>
                  <div>
                    <div style={{fontSize:16,fontWeight:700}}>{item.label}</div>
                    <div style={{fontSize:13,color:'#888',marginTop:1}}>{item.sub}</div>
                  </div>
                </div>
                <svg width="8" height="14" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6" stroke="#ccc" strokeWidth="2" strokeLinecap="round" fill="none"/></svg>
              </div>
              {i<arr.length-1&&<HR/>}
            </div>
          ))}
        </div>
      </Inner>
    </Page>
  );

  // ── HOST ──────────────────────────────────────────────────────────────────
  if (screen==='host') return (
    <ScrollPage>
      <Inner>
        <Back onClick={()=>go('hub')}/>
        <h1 style={{fontSize:38,fontWeight:900,letterSpacing:-1.2,marginBottom:4}}>new lobby</h1>
        <p style={{color:'#888',fontSize:15,marginBottom:40}}>configure your game</p>
        <SecLabel>Difficulty</SecLabel>
        <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:36}}>
          {DIFFS.map(d=><button key={d} className="tap" onClick={()=>setDiff(d)} style={{padding:'9px 20px',borderRadius:100,fontSize:14,fontWeight:600,background:diff===d?'#111':'#fff',color:diff===d?'#fff':'#555',border:`1.5px solid ${diff===d?'#111':'#e8e8e8'}`}}>{d}</button>)}
        </div>
        <SecLabel>Game Mode</SecLabel>
        <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden',marginBottom:36}}>
          {GAME_MODES.map((m,i)=>(
            <div key={m.id}>
              <div className="opt" onClick={()=>setMode(m.id)} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',cursor:'pointer',background:mode===m.id?'#f8f7ff':'#fff'}}>
                <div style={{display:'flex',alignItems:'center',gap:14}}>
                  <span style={{fontSize:20,width:26,textAlign:'center'}}>{m.icon}</span>
                  <div>
                    <div style={{fontSize:15,fontWeight:700,color:mode===m.id?A:'#111'}}>{m.label}</div>
                    <div style={{fontSize:12,color:'#aaa',marginTop:2}}>{m.desc}</div>
                  </div>
                </div>
                {mode===m.id&&<div style={{width:8,height:8,borderRadius:4,background:A}}/>}
              </div>
              {i<GAME_MODES.length-1&&<HR/>}
            </div>
          ))}
        </div>
        <SecLabel>Max Players</SecLabel>
        <div style={{display:'flex',gap:8,marginBottom:36}}>
          {[2,3,4,6,8].map(n=><button key={n} className="tap" onClick={()=>setMaxP(n)} style={{width:48,height:48,borderRadius:12,fontSize:16,fontWeight:700,background:maxP===n?'#111':'#fff',color:maxP===n?'#fff':'#555',border:`1.5px solid ${maxP===n?'#111':'#e8e8e8'}`}}>{n}</button>)}
        </div>
        <SecLabel>Privacy</SecLabel>
        <div style={{display:'flex',gap:10,marginBottom:44}}>
          {[['🌐  public',false],['🔒  private',true]].map(([label,val])=>(
            <button key={label} className="tap" onClick={()=>setPriv(val)} style={{flex:1,padding:12,borderRadius:12,fontSize:14,fontWeight:600,background:priv===val?'#111':'#fff',color:priv===val?'#fff':'#555',border:`1.5px solid ${priv===val?'#111':'#e8e8e8'}`}}>{label}</button>
          ))}
        </div>
        <PrimaryBtn onClick={handleCreate}>create lobby →</PrimaryBtn>
      </Inner>
    </ScrollPage>
  );

  // ── JOIN ──────────────────────────────────────────────────────────────────
  if (screen==='join') return (
    <ScrollPage>
      <Inner>
        <Back onClick={()=>go('hub')}/>
        <h1 style={{fontSize:38,fontWeight:900,letterSpacing:-1.2,marginBottom:4}}>join a game</h1>
        <p style={{color:'#888',fontSize:15,marginBottom:40}}>browse open lobbies or enter a code</p>
        <SecLabel>Private Code</SecLabel>
        <div style={{display:'flex',gap:10,marginBottom:40}}>
          <div style={{flex:1,borderBottom:'2px solid #111',paddingBottom:8}}>
            <input style={{width:'100%',fontSize:24,fontWeight:800,letterSpacing:10,textTransform:'uppercase',color:'#111'}} placeholder="------" value={joinCode} onChange={e=>{setJoinCode(e.target.value.toUpperCase());setRoomErr('');}} maxLength={6}/>
          </div>
          <button className="tap" onClick={()=>handleJoin(joinCode)} style={{background:A,color:'#fff',borderRadius:10,padding:'10px 20px',fontWeight:700,fontSize:15,flexShrink:0}}>join</button>
        </div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
          <SecLabel>Open Lobbies</SecLabel>
          <button onClick={loadRooms} style={{color:A,fontSize:13,fontWeight:600,marginBottom:12}}>↻ refresh</button>
        </div>
        {publicRooms.length===0 ? (
          <div style={{border:'1px solid #f0f0f0',borderRadius:16,padding:'24px 20px',textAlign:'center',color:'#bbb',fontSize:14}}>no open lobbies — hit refresh or create your own</div>
        ) : (
          <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden',marginBottom:16}}>
            {publicRooms.map((l,i)=>(
              <div key={l.code}>
                <div className="opt tap" onClick={()=>handleJoin(l.code)} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',cursor:'pointer'}}>
                  <div>
                    <div style={{fontSize:15,fontWeight:700}}>{l.host}'s room</div>
                    <div style={{fontSize:13,color:'#aaa',marginTop:2}}>{l.gameMode} · {l.difficulty}</div>
                  </div>
                  <div style={{display:'flex',alignItems:'center',gap:12}}>
                    <div><span style={{fontSize:15,fontWeight:700,color:A}}>{l.players}</span><span style={{fontSize:15,color:'#ccc'}}>/{l.maxPlayers}</span></div>
                    <svg width="8" height="14" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6" stroke="#ccc" strokeWidth="2" strokeLinecap="round" fill="none"/></svg>
                  </div>
                </div>
                {i<publicRooms.length-1&&<HR/>}
              </div>
            ))}
          </div>
        )}
        {roomErr&&<p style={{color:'#ff3b30',fontSize:14,textAlign:'center',marginTop:12}}>{roomErr}</p>}
      </Inner>
    </ScrollPage>
  );

  // ── WAITING ROOM ──────────────────────────────────────────────────────────
  if (screen==='waiting') return (
    <Page centered>
      <Inner>
        <Back onClick={()=>go('hub')}/>
        <p style={{fontSize:12,fontWeight:700,letterSpacing:.8,color:'#aaa',textTransform:'uppercase',marginBottom:10}}>Lobby Code</p>
        <h1 style={{fontSize:52,fontWeight:900,letterSpacing:8,marginBottom:6}}>{roomCode}</h1>
        <p style={{fontSize:14,color:'#bbb',marginBottom:36}}>share with friends · {roomData?.gameMode||mode} · {roomData?.difficulty||diff}</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap',marginBottom:36}}>
          {Array.from({length:roomData?.maxPlayers||maxP}).map((_,i)=>{
            const p=(roomData?.players||[])[i];
            const isMe=p?.id===socket.id;
            return (
              <div key={i} style={{border:`1.5px ${!p?'dashed':'solid'} ${isMe?A:p?'#111':'#e0e0e0'}`,borderRadius:14,padding:'12px 16px',minWidth:88,textAlign:'center',opacity:!p?.3:1,background:isMe?'#f8f7ff':'#fff'}}>
                <div style={{fontSize:22,marginBottom:4}}>{!p?'＋':'👤'}</div>
                <div style={{fontSize:13,fontWeight:700,color:isMe?A:'#111'}}>{!p?'open':p.name}</div>
                {p&&<div style={{fontSize:11,fontWeight:600,color:isMe?'#ff9f0a':'#34c759',marginTop:2}}>{isMe?'you':'joined'}</div>}
              </div>
            );
          })}
        </div>
        {isHost
          ? <PrimaryBtn onClick={handleStart} style={{marginBottom:10}}>start game →</PrimaryBtn>
          : <div style={{textAlign:'center',padding:'16px 0',color:'#888',fontSize:15}}>waiting for host to start…</div>
        }
        <GhostBtn onClick={()=>go('hub')}>leave</GhostBtn>
      </Inner>
    </Page>
  );

  // ── RESULTS ───────────────────────────────────────────────────────────────
  if (screen==='results') {
    const sorted = [...players].sort((a,b)=>b.score-a.score);
    const winner = gameResult?.winner || sorted[0];
    return (
      <ScrollPage>
        <Inner>
          <div style={{textAlign:'center',marginBottom:40}}>
            <div style={{fontSize:48,marginBottom:12}}>🏆</div>
            <p style={{fontSize:13,color:'#aaa',fontWeight:600,letterSpacing:.6,textTransform:'uppercase',marginBottom:8}}>game over</p>
            <h1 style={{fontSize:38,fontWeight:900,letterSpacing:-1.2,marginBottom:4}}>
              {winner?.id===socket.id ? 'you won!' : `${winner?.name} wins!`}
            </h1>
            {winner?.id===socket.id
              ? <p style={{fontSize:16,color:'#888'}}>incredible. you dominated.</p>
              : <p style={{fontSize:16,color:'#888'}}>better luck next time.</p>
            }
          </div>

          <SecLabel>Final Scores</SecLabel>
          <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden',marginBottom:32}}>
            {sorted.map((p,i)=>{
              const isMe  = p.id===socket.id;
              const isWin = p.id===winner?.id;
              return (
                <div key={p.id}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',background:isWin?'#f8f7ff':isMe?'#fafafa':'#fff'}}>
                    <div style={{display:'flex',alignItems:'center',gap:14}}>
                      <span style={{fontSize:20}}>{i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`}</span>
                      <div>
                        <div style={{fontSize:16,fontWeight:isWin||isMe?800:600,color:isWin?A:'#111'}}>
                          {p.name}{isMe?' (you)':''}
                        </div>
                        {isWin&&<div style={{fontSize:12,color:A,fontWeight:600,marginTop:1}}>winner · +500 bonus</div>}
                      </div>
                    </div>
                    <span style={{fontSize:20,fontWeight:900,color:isWin?A:'#111'}}>{p.score.toLocaleString()}</span>
                  </div>
                  {i<sorted.length-1&&<HR/>}
                </div>
              );
            })}
          </div>
          <PrimaryBtn onClick={()=>go('hub')}>back to lobby →</PrimaryBtn>
        </Inner>
      </ScrollPage>
    );
  }

  // ── GAME ──────────────────────────────────────────────────────────────────
  if (screen==='game') {
    const sorted  = [...players].sort((a,b)=>b.score-a.score);
    const sz      = Math.min(Math.floor((Math.min(window.innerWidth,480)-40)/9), 50);
    const isTimed = roomData?.gameMode==='timed';
    const tp      = timer/10;
    const selR    = sel ? parseInt(sel.split('-')[0]) : -1;
    const selC    = sel ? parseInt(sel.split('-')[1]) : -1;
    const selCellVal = sel
      ? (fills[sel] ?? wrongFills[sel] ?? (puzzle&&puzzle[selR]?.[selC]!==0?puzzle[selR]?.[selC]:null))
      : null;
    const highlightNum = hoveredNum ?? selCellVal;

    return (
      <ScrollPage>
        {ann&&<div className="announce">{ann}</div>}

        {/* Game-over overlay */}
        {gameResult && !gameResult.transitioning && (
          <>
            {gameResult.iWon && <Fireworks/>}
            <div className="game-over-overlay">
              <div className="game-over-card">
                {gameResult.iWon ? (
                  <>
                    <div style={{fontSize:52,marginBottom:12}}>🏆</div>
                    <h2 style={{fontSize:28,fontWeight:900,letterSpacing:-1,marginBottom:8}}>you won!</h2>
                    <p style={{fontSize:15,color:'#888',marginBottom:4}}>you finished first</p>
                    <p style={{fontSize:13,color:A,fontWeight:700}}>+500 bonus points</p>
                  </>
                ) : (
                  <>
                    <div style={{fontSize:52,marginBottom:12}}>⭐</div>
                    <p style={{fontSize:13,color:'#aaa',fontWeight:600,letterSpacing:.5,textTransform:'uppercase',marginBottom:8}}>game over</p>
                    <h2 style={{fontSize:24,fontWeight:900,letterSpacing:-.5,marginBottom:8}}>
                      <span style={{color:A}}>{gameResult.winner.name}</span> finished first
                    </h2>
                    <p style={{fontSize:15,color:'#888'}}>heading to results…</p>
                  </>
                )}
                <div style={{marginTop:20,padding:'12px 0',borderTop:'1px solid #f0f0f0'}}>
                  <p style={{fontSize:12,color:'#bbb'}}>taking you to the leaderboard…</p>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Nav */}
        <div style={{position:'sticky',top:0,background:'rgba(255,255,255,.92)',backdropFilter:'blur(16px)',WebkitBackdropFilter:'blur(16px)',borderBottom:'1px solid #f0f0f0',zIndex:100,padding:'12px 20px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
          <button onClick={()=>go('hub')} style={{color:A,fontSize:15,fontWeight:600}}>← leave</button>
          <div style={{textAlign:'center'}}>
            <div style={{fontSize:14,fontWeight:700}}>{roomData?.gameMode||'normal'} · {roomData?.difficulty||'medium'}</div>
          </div>
          {isTimed ? (
            <div style={{textAlign:'right'}}>
              <div style={{fontSize:12,fontWeight:700,color:tp<.4?'#ff3b30':'#888'}}>{timer}s</div>
              <div style={{width:48,height:4,background:'#f0f0f0',borderRadius:2,marginTop:3,overflow:'hidden'}}>
                <div style={{height:'100%',width:`${tp*100}%`,background:tp<.4?'#ff3b30':tp<.7?'#ff9500':A,borderRadius:2,transition:'width 1s linear'}}/>
              </div>
            </div>
          ) : <div style={{width:60}}/>}
        </div>

        <div style={{maxWidth:540,margin:'0 auto',padding:'24px 20px 60px'}}>

          {/* Score */}
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-end',marginBottom:28,paddingBottom:20,borderBottom:'1px solid #f0f0f0'}}>
            <div>
              <p style={{fontSize:12,fontWeight:700,letterSpacing:.6,color:'#bbb',textTransform:'uppercase'}}>your score</p>
              <p style={{fontSize:44,fontWeight:900,letterSpacing:-1.5,lineHeight:1,marginTop:4}}>{myScore.toLocaleString()}</p>
            </div>
            <div style={{textAlign:'right'}}>
              <p style={{fontSize:12,fontWeight:700,letterSpacing:.6,color:'#bbb',textTransform:'uppercase'}}>combo</p>
              <p style={{fontSize:32,fontWeight:900,color:myCombo>1?A:'#e8e8e8',marginTop:4}}>{myCombo>1?`×${myCombo}`:'—'}</p>
            </div>
          </div>

          {/* Board */}
          {puzzle&&(
            <>
              <div style={{display:'flex',justifyContent:'center',marginBottom:8}}>
                <div style={{border:'2px solid #111',borderRadius:8,overflow:'hidden'}}>
                  {puzzle.map((row,r)=>(
                    <div key={r} style={{display:'flex'}}>
                      {row.map((val,c)=>{
                        const k        = `${r}-${c}`;
                        const fill     = fills[k];
                        const wrong    = wrongFills[k];
                        const given    = val!==0;
                        const isSel    = sel===k;
                        const alt      = (Math.floor(r/3)+Math.floor(c/3))%2===0;
                        const inSelRow = selR>=0&&r===selR;
                        const inSelCol = selC>=0&&c===selC;
                        const inSelBox = selR>=0&&Math.floor(r/3)===Math.floor(selR/3)&&Math.floor(c/3)===Math.floor(selC/3);
                        const cellNum  = fill??wrong??(given?val:null);
                        const isSameNum = highlightNum&&cellNum===highlightNum;
                        let bg = alt?'#f9f9fb':'#fff';
                        if (inSelRow||inSelCol||inSelBox) bg='#f0f0f8';
                        if (isSameNum) bg='#e8e4ff';
                        if (isSel)    bg='#ede9ff';
                        const displayVal = fill??wrong??(given?val:null);
                        const color  = given?'#aaa':fill?'#111':wrong?'#ff3b30':'#ccc';
                        const weight = given?500:(fill||wrong)?800:400;
                        return (
                          <div key={c} className={given||fill?undefined:'cell-hover'}
                            style={{width:sz,height:sz,display:'flex',alignItems:'center',justifyContent:'center',background:bg,color,fontWeight:weight,fontSize:Math.floor(sz*.42),cursor:'pointer',borderRight:(c+1)%3===0&&c!==8?'2px solid #111':'1px solid #e8e8e8',borderBottom:(r+1)%3===0&&r!==8?'2px solid #111':'1px solid #e8e8e8',outline:isSel?`2px solid ${A}`:'none',outlineOffset:-2,transition:'background .08s',userSelect:'none'}}
                            onClick={()=>handleCellClick(r,c)}>
                            {displayVal??(isSel?<span style={{opacity:.2}}>?</span>:'')}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
              <p style={{textAlign:'center',fontSize:12,color:'#ccc',marginBottom:16}}>
                {sel?'pick a number':'tap a cell to select'}
              </p>
              {/* Numpad */}
              <div style={{display:'grid',gridTemplateColumns:'repeat(9,1fr)',gap:6,marginBottom:32}}>
                {[1,2,3,4,5,6,7,8,9].map(n=>(
                  <button key={n} className="tap" onClick={()=>handleNumpad(n)} onMouseEnter={()=>setHoveredNum(n)} onMouseLeave={()=>setHoveredNum(null)}
                    style={{aspectRatio:'1',borderRadius:10,fontSize:18,fontWeight:700,background:'#111',color:'#fff',border:'none',cursor:'pointer'}}>
                    {n}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Leaderboard */}
          <SecLabel>Leaderboard</SecLabel>
          <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden',marginBottom:28}}>
            {sorted.length===0
              ? <div style={{padding:'20px',textAlign:'center',color:'#bbb',fontSize:14}}>waiting for scores…</div>
              : sorted.map((p,i)=>(
                <div key={p.id}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'14px 20px',background:p.id===socket.id?'#f8f7ff':'#fff'}}>
                    <div style={{display:'flex',alignItems:'center',gap:14}}>
                      <span style={{fontSize:13,fontWeight:800,color:'#ccc',minWidth:20}}>#{i+1}</span>
                      <div>
                        <div style={{fontSize:15,fontWeight:p.id===socket.id?800:600,color:p.id===socket.id?A:'#111'}}>{p.name}{p.id===socket.id?' (you)':''}</div>
                        {p.combo>1&&<div style={{fontSize:12,color:'#ff9500',fontWeight:600}}>🔥 ×{p.combo}</div>}
                      </div>
                    </div>
                    <span style={{fontSize:17,fontWeight:800,color:p.id===socket.id?A:'#111'}}>{p.score.toLocaleString()}</span>
                  </div>
                  {i<sorted.length-1&&<HR/>}
                </div>
              ))
            }
          </div>

          {/* Feed */}
          <SecLabel>Live</SecLabel>
          <div style={{border:'1px solid #f0f0f0',borderRadius:16,overflow:'hidden'}}>
            {feed.length===0
              ? <div style={{padding:'20px',textAlign:'center',color:'#bbb',fontSize:14}}>no moves yet — be first!</div>
              : feed.map((a,i)=>(
                <div key={i}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 20px'}}>
                    <div style={{display:'flex',alignItems:'center',gap:10}}>
                      <span style={{fontSize:13,color:a.ok?'#34c759':'#ff3b30',fontWeight:700}}>{a.ok?'✓':'✗'}</span>
                      <span style={{fontSize:14,fontWeight:600}}>{a.name}</span>
                      <span style={{fontSize:14,color:'#bbb'}}>→ {a.cell}</span>
                    </div>
                    <span style={{fontSize:13,fontWeight:700,color:a.ok?'#34c759':'#ff3b30'}}>{a.ok?'+100':'−200'}</span>
                  </div>
                  {i<feed.length-1&&<HR/>}
                </div>
              ))
            }
          </div>

        </div>
      </ScrollPage>
    );
  }

  return null;
}