const strokes = {
  camera:
    "M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm12 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  attach:
    "m20 11-9 9a5.66 5.66 0 0 1-8-8l9-9a4.24 4.24 0 1 1 6 6l-9 9a2.12 2.12 0 0 1-3-3l8-8",
  add: "M12 5v14M5 12h14",
  menu: "M4 6h16M4 12h16M4 18h11",
  down: "m6 9 6 6 6-6",
  more: "M5 12h.5m6.5 0h.5m6.5 0h.5",
  document:
    "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h5",
  close: "m6 6 12 12M6 18 18 6",
  audio: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  search:
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z",
  formula: "M17 5a3 3 0 0 0-5 1l-3 12a3 3 0 0 1-5 1m3-9h8m-1 4 6 6m0-6-6 6",
  code: "m7 7-5 5 5 5M17 7l5 5-5 5m-3-13-4 16",
  notebook:
    "M7 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 7h4m-4 5h4m-4 5h4m4-9h5m-5 4h3",
  library: "M4 4v16m4-16v16m4-15v15m3-16 5 15",
  tools: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zm11 3h7m-3.5-3.5v7",
  outline: "M4 6h1m-1 6h1m-1 6h1m5-12h10m-10 6h10m-10 6h10",
  reply: "M4 5h16v12H9l-5 4zM8 9h8m-8 4h5",
};

export function StudyIcon({ name }: { name: keyof typeof strokes }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={strokes[name]} />
    </svg>
  );
}
