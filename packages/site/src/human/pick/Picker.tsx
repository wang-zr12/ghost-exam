import { useEffect, useState } from "react";
import { loadProctor, chores, type ProctorData } from "../../proctor/data.js";
import { humanMode } from "../../copy.js";
import type { PlayableTask } from "./taskManifest.js";
import "./pick.css";

// The task picker (R3.1, R3.3). Lists the tasks from the manifest; a playable
// task offers "Start", an unavailable one shows "Not frozen yet" and no action.
// Per "the hero task first", the caller passes only the playable set until t1
// is proven end to end.

export interface PickerProps {
  tasks: PlayableTask[];
  onPick: (taskId: string) => void;
}

export function Picker({ tasks, onPick }: PickerProps): React.JSX.Element {
  const [data, setData] = useState<ProctorData | null>(null);
  useEffect(() => {
    let active = true;
    void loadProctor().then(value => { if (active) setData(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return (
    <section className="picker">
      <h1 className="picker__title">Pick a chore. Beat the agents.</h1>
      <p className="picker__intro">{humanMode.intro}</p>
      <ul className="picker__list">
        {tasks.map(({ entry, playable }) => (
          <li className="picker__item" key={entry.id}>
            <span className="picker__item-id mono">{entry.id.toUpperCase()}</span>
            <span className="picker__item-title">{chores[entry.id] ?? entry.title}</span>
            <p className="picker__memo">{entry.memo.split("\n").filter(line => line.trim() && !/^(TO:|FROM:|RE:)/.test(line))[0]}</p>
            {data?.tasks.find(task => task.id === entry.id) && <span className="picker__agents mono">AGENTS: {data.tasks.find(task => task.id === entry.id)!.passed}/{data.tasks.find(task => task.id === entry.id)!.total}</span>}
            {playable ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => onPick(entry.id)}
              >
                {humanMode.startShift}
              </button>
            ) : (
              <span className="picker__item-tag mono">{humanMode.notYetAvailable}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
