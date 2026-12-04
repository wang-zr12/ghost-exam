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
  return (
    <section className="picker">
      <h1 className="picker__title">{humanMode.introTitle}</h1>
      <p className="picker__intro">{humanMode.intro}</p>
      <ul className="picker__list">
        {tasks.map(({ entry, playable }) => (
          <li className="picker__item" key={entry.id}>
            <span className="picker__item-id mono">{entry.id.toUpperCase()}</span>
            <span className="picker__item-title">{entry.title}</span>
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
