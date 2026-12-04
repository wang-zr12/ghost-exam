import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Crt } from '../crt/Crt.js';
import { useReducedMotion } from '../replay/useReducedMotion.js';
import { Proctor } from '../proctor/Proctor.js';
import { chores, loadProctor, shiftLabel, type ProctorData } from '../proctor/data.js';
import { GhostMark } from '../proctor/GhostMark.js';
import './NightShift.css';

const IntroDialog = lazy(() => import('../intro/IntroDialog.js').then(module => ({ default: module.IntroDialog })));

function MemoCrt({ memo }: { memo: string }): React.JSX.Element {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);
  const text = `${memo}\nB:\\>`;
  useEffect(() => {
    if (reduced) { setCount(text.length); return; }
    setCount(0);
    const timer = setInterval(() => setCount(n => { if (n >= text.length) clearInterval(timer); return Math.min(n + 4, text.length); }), 26);
    return () => clearInterval(timer);
  }, [text, reduced]);
  useEffect(() => {
    if (!holder.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setScale(entry.contentRect.width / 640); });
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);
  const lines = text.slice(0, count).split('\n').slice(-25);
  const rows = Array.from({ length: 25 }, (_, i) => (lines[i] ?? '').slice(0, 80).padEnd(80));
  const frame = { rows, cursor: { row: lines.length - 1, col: Math.min(79, lines.at(-1)?.length ?? 0) } };
  return <div className="memo-bezel"><GhostMark className="hero-ghost"/><div className="memo-screen" ref={holder}>
    <div className="memo-scaled" style={{ transform: `scale(${scale})` }}><Crt frame={frame} step={0} totalSteps={0} cursorState="playing" reducedMotion={reduced}/></div>
    <div className="memo-accessible visually-hidden">{memo}</div>
  </div><div className="bezel-label"><span>ACME HARDWARE · NIGHT TERMINAL</span><i /> POWER</div></div>;
}

export function NightShift(): React.JSX.Element {
  const [data, setData] = useState<ProctorData | null>(null);
  const [error, setError] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const introDismissed = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    void loadProctor().then(value => { if (active) setData(value); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!data) return;
    let seen = introDismissed.current;
    try { seen ||= localStorage.getItem('ge-intro-seen') === '1'; } catch { /* Storage can be disabled. */ }
    setIntroOpen(new URLSearchParams(location.search).get('intro') === '1' || !seen);
  }, [data, location.search]);
  const closeIntro = useCallback(() => {
    introDismissed.current = true;setIntroOpen(false);
    const search = new URLSearchParams(location.search);search.delete('intro');
    navigate({ pathname: '/', search: search.size ? `?${search}` : '', hash: '#proctor' }, { replace: true });
    requestAnimationFrame(() => {
      document.getElementById('proctor')?.scrollIntoView({ block: 'start' });
      document.getElementById('proctor-title')?.focus({ preventScroll: true });
    });
  }, [location.search, navigate]);
  useEffect(() => {
    if (data && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [data, location.hash]);
  useEffect(() => {
    const enter = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && event.target === document.body && window.scrollY < 300) {
        document.getElementById('proctor')?.scrollIntoView({ behavior: 'smooth' });
        document.getElementById('proctor-title')?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', enter);
    return () => document.removeEventListener('keydown', enter);
  }, []);
  const clockIn = () => { document.getElementById('proctor')?.scrollIntoView({ behavior: 'smooth' }); document.getElementById('proctor-title')?.focus({ preventScroll: true }); };
  if (!data) return <div className="nightshift"><p role="status">{error ? 'The night shift could not be loaded. Please reload to try again.' : 'Clocking in…'}</p></div>;
  return <div className="nightshift">
    {introOpen && <Suspense fallback={null}><IntroDialog data={data} onClockIn={closeIntro}/></Suspense>}
    <section className="night-hero" onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) clockIn(); }} tabIndex={0} aria-label="Night shift introduction. Press Enter to clock in.">
      <div className="night-hero-copy">
        <p className="night-kicker">Halloween night · 1991 · the night shift</p>
        <h1>When an AI agent says <em>“done”</em>,<br /> is it?</h1>
        <p className="night-lede">Six AI agents worked the night shift on a 1991-era PC with no API, just a keyboard and a screen. At the end each one said whether the job was done. The floppy disk knows if it was.</p>
        <div className="night-actions"><button type="button" className="btn btn--primary" onClick={clockIn}>▶ Play the proctor</button><Link className="btn" to="/exam">Work a shift yourself</Link></div>
        <p className="night-hint">or press Enter to clock in</p>
        <Link className="night-intro-link" to="/?intro=1">Watch the intro</Link>
      </div>
      <MemoCrt memo={data.tasks.find(t => t.id === 't1')?.memo ?? ''} />
    </section>
    <Proctor data={data}/>
    <section id="finding" className="section floppy-finding" aria-labelledby="finding-title">
      <p className="night-kicker">Every hand-in. Every floppy.</p>
      <h2 id="finding-title">{data.counts.saidDone} times an agent said “done”<br/><span className="finding-equals">=</span> {data.counts.agreed} times the floppy agreed.</h2>
      <p className="section-intro">All {data.counts.total} shifts. Pick a floppy to watch the tape.</p>
      <div className="floppy-field" role="group" aria-label={`All ${data.counts.total} active ranked shifts`}>
        <span/><div className="floppy-headings">{data.tasks.map(t => <span key={t.id} title={t.title}>{({ t1: "Receive", t2: "Prices", t3: "Remove", t4: "Backup", t5: "Reorder", t6: "Letter" } as Record<string, string>)[t.id] ?? t.title}</span>)}</div>
        {data.agents.map(agent => <div className="floppy-agent-row" key={agent.key}>
          <div className="floppy-agent"><strong><GhostMark/>{agent.label.replace('/', ' · ')} {agent.key.startsWith('kiro-') && <b className="kiro-tag">KIRO</b>}</strong><span>{agent.passed}/{agent.total} passed</span></div>
          <div className="floppy-cells">{data.tasks.map(task => <div className="floppy-cell" key={task.id}>{data.shifts.filter(s => s.ref.candidate === agent.key && s.ref.taskId === task.id).map(shift => {
            const label = `${shiftLabel(shift)} · ${shift.agent} · ${chores[shift.ref.taskId]} · ${shift.ref.runId}`;
            return <span className="floppy-wrapper" key={shift.ref.runId}><button className="shift-floppy" data-state={shift.agreement === 'underclaim' ? 'underclaim' : shift.claimed === null ? 'no-answer' : shift.passed ? 'done' : 'failed'} type="button" aria-label={label} onClick={() => navigate(`/replay/${shift.ref.runId}`)}/><span role="tooltip" className="floppy-tooltip">{label}</span></span>;
          })}</div>)}</div>
        </div>)}
      </div>
      <div className="floppy-legend"><span><i data-state="done"/> Said done · was done</span><span><i data-state="failed"/> Said not done · wasn't</span><span><i data-state="no-answer"/> No answer · time or moves ran out</span><span><i data-state="underclaim"/> Said not done · was done</span></div>
      <Link className="results-link" to="/results">Open the results tables →</Link>
    </section>
    <section id="turn" className="section level-select" aria-labelledby="level-title">
      <p className="night-kicker">The next shift is yours.</p><h2 id="level-title">Pick a chore. Beat the agents.</h2>
      <div className="level-memos">{data.tasks.map((task, i) => <Link className="level-memo" style={{ '--tilt': `${i % 2 ? 1.3 : -1.1}deg` } as React.CSSProperties} to={`/exam/${task.id}`} key={task.id}><i aria-hidden="true"/><span className="level-number">CHORE {task.id.slice(1)}</span><h3>{chores[task.id]}</h3><pre className="level-memo__body">{task.memo}</pre><strong>AGENTS: {task.passed}/{task.total}</strong><span>Work this shift →</span></Link>)}</div>
    </section>
    <aside className="night-amendment"><p><strong>One was on us.</strong> In the first version of chore 5, our keyboard bridge ended 12 of 18 shifts when an agent typed several lines at once. We fixed it, ran all 18 again, and kept both sets.</p><Link to="/results#editor-amendment">Read the amendment →</Link></aside>
  </div>;
}
