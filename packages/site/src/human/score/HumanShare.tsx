import { useState } from "react";

interface HumanShareProps {
  readonly verdict: string;
  readonly outcome: string;
  readonly steps: number;
  readonly url: string;
}

const publicExam = "https://wang-zr12.github.io/ghost-exam/exam";

function shareUrl(url: string): string {
  // Only the public task id may enter a shared result. In particular, never
  // include a private host, account name, local trace id or query string.
  const path = new URL(url, publicExam).pathname;
  const task = /\/exam\/(t[1-6])\/?$/.exec(path)?.[1];
  return task ? publicExam + "/" + task : publicExam;
}

function makeResultCard({ verdict, outcome, steps }: HumanShareProps): string {
  const card = document.createElement("canvas");
  card.width = 1200;
  card.height = 630;
  const ink = card.getContext("2d");
  if (!ink) throw new Error("Canvas unavailable");
  ink.fillStyle = "#ece5d6";
  ink.fillRect(0, 0, card.width, card.height);
  ink.fillStyle = "#26231f";
  ink.font = "bold 32px monospace";
  ink.fillText("GHOST EXAM  /  NIGHT SHIFT", 64, 88);
  ink.fillRect(64, 116, 1072, 3);
  ink.font = "bold 92px monospace";
  ink.fillStyle = "#922f28";
  ink.fillText(verdict.toUpperCase(), 64, 267, 1072);
  ink.fillStyle = "#26231f";
  ink.font = "bold 48px monospace";
  ink.fillText(outcome.toUpperCase(), 64, 367, 1072);
  ink.font = "32px monospace";
  ink.fillText(steps + (steps === 1 ? " step" : " steps"), 64, 438);
  ink.fillText("#KiroweenHackathon26", 64, 562);
  return card.toDataURL("image/png");
}

export function HumanShare(props: HumanShareProps): React.JSX.Element {
  const [status, setStatus] = useState("");
  const [showText, setShowText] = useState(false);
  const text = `I covered the night shift on Ghost Exam: ${props.verdict}, ${props.outcome}, ${props.steps} steps. Your turn: ${shareUrl(props.url)} #KiroweenHackathon26`;

  async function copyResult(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setShowText(false);
      setStatus("Result copied.");
    } catch {
      setShowText(true);
      setStatus("Select and copy your result below.");
    }
  }

  function downloadCard(): void {
    try {
      const link = document.createElement("a");
      link.download = "ghost-exam-result.png";
      link.href = makeResultCard(props);
      link.click();
      setStatus("Result card ready to download.");
    } catch {
      setStatus("The PNG could not be created. You can still copy the result.");
    }
  }

  return (
    <div className="human-share">
      <button className="btn btn--secondary" type="button" onClick={copyResult}>Copy result</button>{" "}
      <button className="btn btn--secondary" type="button" onClick={downloadCard}>Download result card (PNG)</button>
      <p role="status">{status}</p>
      {showText && <textarea aria-label="Share text" readOnly value={text} onFocus={e => e.currentTarget.select()} />}
    </div>
  );
}
