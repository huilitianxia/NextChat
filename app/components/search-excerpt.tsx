export function Excerpt({ text, term }: { text: string; term: string }) {
  const keys = term.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  if (!keys.length) return <>{text}</>;
  const pattern = new RegExp(
    "(" +
      keys.map((s) => s.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&")).join("|") +
      ")",
    "gi",
  );
  return (
    <>
      {text
        .split(pattern)
        .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}
