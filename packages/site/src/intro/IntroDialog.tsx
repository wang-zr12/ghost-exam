import { useEffect, useRef } from 'react';
import type { ProctorData } from '../proctor/data.js';
import scene from './scene.html?raw';
import styles from './scene.css?raw';
import { mountIntro } from './runtime.js';
import './intro.css';

export function IntroDialog({ data, onClockIn }: { data: ProctorData; onClockIn: () => void }): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null), host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = dialog.current!, container = host.current!;
    const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${styles}</style>${scene}`;
    const previousOverflow = document.body.style.overflow;document.body.style.overflow = 'hidden';
    element.showModal();const stop = mountIntro(root, data, () => { element.close(); onClockIn(); });
    return () => { stop();element.close();root.replaceChildren();document.body.style.overflow = previousOverflow; };
  }, [data, onClockIn]);
  return <dialog className="ghost-intro-dialog" aria-label="Ghost Exam introduction" ref={dialog} onCancel={event => event.preventDefault()}>
    <div ref={host}/>
  </dialog>;
}
