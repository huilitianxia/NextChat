const strokes = {
  bolt: "M13 2 4 14h7l-1 8 10-13h-7l1-7Z",
  flask:
    "M8 3h8M10 3v6L4 19a1.3 1.3 0 0 0 1 2h14a1.3 1.3 0 0 0 1-2L14 9V3M7.5 13h9M11 17h.1",
  capsule:
    "M19.5 4.5a5 5 0 0 1 0 7l-8 8a5 5 0 0 1-7-7l8-8a5 5 0 0 1 7 0ZM8.5 8.5l7 7",
  clinic: "M5 4h14l1 1v14l-1 1H5l-1-1V5ZM12 8v8M8 12h8",
  copy: "M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16H3V5a2 2 0 0 1 2-2h10v2",
  check: "m4 12 5 5L20 6",
  trash:
    "M3 6h18M9 6V3h6v3M5 6l1.2 14a1 1 0 0 0 1 .9h9.6a1 1 0 0 0 1-.9L19 6M10 10v7m4-7v7",
  devices:
    "M11 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1M6 21h5M9 17v4M15 9h6a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1M17.5 18h1",
  compose:
    "M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M18 2l4 4L11 17l-5 1 1-5Z",
  shrink: "M3 9h6V3M21 15h-6v6M9 9 3 3m12 12 6 6",
  camera:
    "M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm12 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  attach:
    "m20 11-9 9a5.66 5.66 0 0 1-8-8l9-9a4.24 4.24 0 1 1 6 6l-9 9a2.12 2.12 0 0 1-3-3l8-8",
  send: "M12 20V4m-7 7 7-7 7 7",
  add: "M12 5v14M5 12h14",
  menu: "M4 6h16M4 12h16M4 18h11",
  down: "m6 9 6 6 6-6",
  more: "M5 12h.5m6.5 0h.5m6.5 0h.5",
  grip: "M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2",
  pin: "m14 3 7 7-4 1-4 5-1 4-8-8 4-1 5-4zM8 16l-5 5",
  document:
    "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h5",
  close: "m6 6 12 12M6 18 18 6",
  audio: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  find: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5L21 21",
  search:
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z",
  formula: "M17 5a3 3 0 0 0-5 1l-3 12a3 3 0 0 1-5 1m3-9h8m-1 4 6 6m0-6-6 6",
  code: "m7 7-5 5 5 5M17 7l5 5-5 5m-3-13-4 16",
  notebook:
    "M7 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 7h4m-4 5h4m-4 5h4m4-9h5m-5 4h3",
  library: "M4 4v16m4-16v16m4-15v15m3-16 5 15",
  back: "M20 12H4m7-7-7 7 7 7",
  box: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10",
  workbench:
    "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18m-7 0v11m-8-6h5m-2.5-2.5v5",
  tools: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zm11 3h7m-3.5-3.5v7",
  outline: "M4 6h1m-1 6h1m-1 6h1m5-12h10m-10 6h10m-10 6h10",
  slides: "M3 4h18M5 4v12h14V4M12 16v5m-4 0h8M8 12V9m4 3V7m4 5v-2",
  art: "M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M3 17l5-5 4 4 3-3 5 5M17 2v7m-3.5-3.5h7",
  expand: "M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7",
  combine: "M8 5V3h9l4 4v12h-3M4 6h8l4 4v11H4zM11 6v5h5M7 14h6m-6 3h4",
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
      strokeWidth={name === "more" || name === "grip" ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={strokes[name]} />
    </svg>
  );
}
