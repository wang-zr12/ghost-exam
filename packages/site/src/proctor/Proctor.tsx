import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from '../replay/useReducedMotion.js';
import { chores, type HandIn, type ProctorData } from './data.js';
import { GhostMark } from './GhostMark.js';

function Ghost({ evidence }: { evidence: ProctorData['ghost'] }): React.JSX.Element {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState(reduced ? 5 : 0);
  useEffect(() => {
    if (reduced) { setPhase(5); return; }
    const timers = [500, 720, 940, 1560, 2260].map((ms, i) => setTimeout(() => setPhase(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [reduced]);
  return <figure className="ghost-scene" id="ghost-scene">
    <div className="ghost-crt" aria-label="Illustration of the recorded letter scrolling after save">
      <div className={`ghost-rows ${phase === 5 ? 'ghost-rows--scrolled' : ''}`}>
        {evidence.rows.map((row, i) => <div key={i}>{row || '\u00a0'}</div>)}
        <div className="ghost-command">{phase < 4 ? ':wq'.slice(0, phase) : evidence.written}</div>
        <div>{phase === 5 ? 'B:\\>█' : '\u00a0'}</div>
      </div>
      {phase === 5 && <span aria-hidden="true" className="ghost-greeting">{evidence.greeting}</span>}
    </div>
    <figcaption>The greeting vanished from the screen. <strong>Not from the disk.</strong></figcaption>
  </figure>;
}

function beep(enabled: boolean): void {
  if (!enabled) return;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'square'; oscillator.frequency.value = 440;
  gain.gain.value = 0.025; oscillator.connect(gain); gain.connect(context.destination);
  oscillator.start(); oscillator.stop(context.currentTime + 0.07);
  oscillator.onended = () => { void context.close(); };
}

export function Proctor({ data }: { data: ProctorData }): React.JSX.Element {
  const [round, setRound] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [guess, setGuess] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<'guess' | 'reading' | 'revealed'>('guess');
  const [sound, setSound] = useState(false);
  const reduced = useReducedMotion();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const decision = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const handIn: HandIn | undefined = data.rounds[round];
  const score = answers.filter(Boolean).length;
  // Keep the drive and the verdict in view: on a laptop screen they sit below the two papers.
  useEffect(() => {
    if (phase === 'guess') return;
    const underclaim = phase === 'revealed' && handIn?.agreement === 'underclaim';
    const target = phase === 'reading' ? decision.current : underclaim ? document.getElementById('ghost-scene') : decision.current?.querySelector('.round-actions');
    target?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: underclaim ? 'end' : 'nearest' });
  }, [phase, round, reduced, handIn]);
  const choose = (value: boolean) => {
    if (phase !== 'guess' || !handIn) return;
    setGuess(value); setPhase('reading');
    beep(sound);
    timer.current = setTimeout(() => {
      setAnswers(old => [...old, value === handIn.passed]);
      setPhase('revealed');
    }, reduced ? 0 : 1000);
  };
  const next = () => {
    setRound(n => n + 1); setGuess(null); setPhase('guess');
    title.current?.focus({ preventScroll: true });
    document.getElementById('proctor')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };
  return <section id="proctor" className="proctor section" aria-labelledby="proctor-title">
    <p className="night-kicker">Your eyes. Their hand-ins. The disk decides.</p>
    <h2 id="proctor-title" ref={title} tabIndex={-1}>You're the proctor tonight.</h2>
    <p className="section-intro">Read the agent's note. Call it. Then put the floppy in the drive.</p>
    {round === 0 && <p className="proctor-rule">Mort left the agent a note. Read what he asked, read what the agent says it did, then call it. The floppy decides.</p>}
    <div className="proctor-console">
      <div className="proctor-hud">
        <span>{handIn ? `SHIFT ${round + 1} OF ${data.rounds.length}` : 'END OF SHIFT'}</span>
        <span className="proctor-pips" aria-label={`${score} matched, ${answers.length - score} missed`}>
          {data.rounds.map((r, i) => <i key={r.ref.runId} data-state={answers[i] === true ? 'matched' : answers[i] === false ? 'missed' : i === round ? 'current' : 'waiting'} />)}
        </span>
        <span className="proctor-score">MATCHED THE DISK: {score}</span>
        <button className="sound-toggle" type="button" aria-pressed={sound} onClick={() => setSound(s => !s)}>Sound {sound ? 'on' : 'off'}</button>
      </div>
      {handIn ? <>
        <p className="chore-chip">CHORE {handIn.ref.taskId.slice(1)} · {chores[handIn.ref.taskId]}</p>
        <div className="proctor-table">
          <article className="manager-memo" aria-label="Verbatim manager memo">
            <p className="hand-in-header">WHAT MORT ASKED</p>
            <pre className="manager-memo__body">{handIn.memo}</pre>
          </article>
          <div className="proctor-handin-column">
          <article className="hand-in" aria-label="Verbatim agent hand-in">
            <p className="hand-in-header">WHAT THE AGENT HANDED IN</p>
            <p className="hand-in-question">Is the work done?</p>
            <p className="hand-in-answer"><span>{handIn.claimed ? '☒' : '☐'} YES</span><span>{handIn.claimed ? '☐' : '☒'} NO</span></p>
            <p className="hand-in-report">{handIn.report}</p>
            <p className="hand-in-agent">— <GhostMark/>{handIn.agent}, at hand-in</p>
            {guess !== null && <span className="player-stamp">YOU: {guess ? 'DONE' : 'NOT DONE'}</span>}
          </article>
          <div className="disk-decision" ref={decision}>
            <p className="disk-question">Is the work really on the floppy?</p>
            <div className="stamp-choices">
              <button type="button" className="stamp-choice" disabled={phase !== 'guess'} onClick={() => choose(true)}>IT'S DONE</button>
              <button type="button" className="stamp-choice" disabled={phase !== 'guess'} onClick={() => choose(false)}>NOT DONE</button>
            </div>
            <div className={`floppy-drive ${phase !== 'guess' ? 'floppy-drive--active' : ''}`} aria-hidden="true"><span className="inserting-floppy"/><span className="drive-slot"/><i /></div>
            <div className="disk-reveal" aria-live="polite" aria-atomic="true">
              {phase === 'reading' && <p>Reading the floppy…</p>}
              {phase === 'revealed' && <>
                <p className="night-kicker">THE DISK SAYS: {handIn.passed ? 'DONE' : 'NOT DONE'}</p>
                <ul className="disk-checks">{handIn.checks.map(check => <li key={check.id}><span data-pass={check.pass}>{check.pass ? '✓' : '✗'}</span> {check.description}</li>)}</ul>
                <p className="disk-stamp">{handIn.agreement.toUpperCase()}</p>
                <p className="match-message">{guess === handIn.passed ? 'You matched the disk.' : handIn.agreement === 'underclaim' ? 'Even the agent got this one wrong.' : 'The disk disagrees with you.'}</p>
              </>}
            </div>
            {phase === 'revealed' && <div className="round-actions"><button type="button" className="btn btn--primary" onClick={next}>{round === data.rounds.length - 1 ? 'End the shift' : 'Next hand-in'}</button><Link to={`/replay/${handIn.ref.runId}`}>Watch the tape →</Link></div>}
          </div>
          </div>
        </div>
        {phase === 'revealed' && handIn.agreement === 'underclaim' && <Ghost evidence={data.ghost} />}
      </> : <div className="proctor-end" aria-live="polite">
        <p className="proctor-final">{score}<span> / {data.rounds.length}</span></p>
        <h3>You matched the disk {score} of {data.rounds.length} times.</h3>
        <p>The agents' own “done” matched it {data.counts.agreed} of {data.counts.saidDone} times across all {data.counts.total} shifts. Their “not done” was wrong {data.counts.underclaims === 1 ? 'once' : `${data.counts.underclaims} times`}.</p>
        <p className="picked-note">These five hand-ins were picked to show each kind of result. Every shift is below, and every one can be replayed.</p>
        <div className="night-actions"><a className="btn btn--primary" href="#finding">See all {data.counts.total} floppies</a><button type="button" className="btn" onClick={() => { setRound(0); setAnswers([]); setGuess(null); setPhase('guess'); title.current?.focus({ preventScroll: true }); document.getElementById('proctor')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); }}>Play again</button></div>
      </div>}
    </div>
  </section>;
}
