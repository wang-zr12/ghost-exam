import { useEffect, useState } from "react";
import { armSound, soundLabel, soundState, subscribeSound, toggleSound } from "./engine.js";

/** One switch for the site's synthesized sound; every instance shows the same state. */
export function SoundToggle({ className = "sound-toggle" }: { className?: string }): React.JSX.Element {
  const [state, setState] = useState(soundState);
  useEffect(() => {
    armSound();
    setState(soundState());
    return subscribeSound(setState);
  }, []);
  return (
    <button type="button" className={className} aria-pressed={state.running} data-sound-toggle="" onClick={toggleSound}>
      {soundLabel(state)}
    </button>
  );
}
