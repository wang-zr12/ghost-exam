/** The small ghost that stands for an AI agent across the site (same outline as the intro). */
export function GhostMark({ className = 'ghost-mark' }: { className?: string }): React.JSX.Element {
  return <svg className={className} viewBox="0 0 240 240" aria-hidden="true" focusable="false">
    <path d="M110 14C55 14 28 58 28 112V206Q42 228 58 208Q74 188 90 208Q106 228 122 208Q138 188 154 208Q170 228 186 208Q194 199 194 194V112C194 58 165 14 110 14Z" fill="currentColor"/>
    <ellipse cx="96" cy="98" rx="9" ry="13" fill="#0b1018"/>
    <ellipse cx="134" cy="98" rx="9" ry="13" fill="#0b1018"/>
  </svg>;
}
