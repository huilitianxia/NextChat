export { default as TideMark } from "./tide-mark";
import { useId } from "react";

export type HomeAction = "photo" | "files" | "slides" | "image";
export const HOME_ACTIONS: { id: HomeAction; name: string; detail: string }[] =
  [
    { id: "photo", name: "拍题讲解", detail: "拍照或多图提问" },
    { id: "files", name: "读文件", detail: "读课件、看数据" },
    { id: "slides", name: "做 PPT", detail: "生成可编辑演示" },
    { id: "image", name: "画图改图", detail: "配图与局部精修" },
  ];

const colors = {
  photo: ["#55c9be", "#047971", "#f1fffd"],
  files: ["#72b7ff", "#3566d1", "#f4faff"],
  slides: ["#ffa95c", "#e55939", "#fff7ec"],
  image: ["#b59afb", "#7453cc", "#fff8fd"],
};

// Layered vectors stay crisp in the small mobile launch row, including when printed.
export function StudioSymbol({ kind }: { kind: HomeAction }) {
  const id = useId().replace(/:/g, "");
  const [light, dark, paper] = colors[kind];
  const ink = "url(#" + id + ")";
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".87" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      {kind === "photo" ? (
        <>
          <path
            fill={ink}
            d="M6 16a5 5 0 0 1 5-5h4l2-3a4 4 0 0 1 3-2h8a4 4 0 0 1 3 2l2 3h4a5 5 0 0 1 5 5v18a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z"
          />
          <path
            d="M8 21v-4a4 4 0 0 1 4-4h3"
            stroke="white"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity=".45"
          />
          <circle cx="24" cy="26" r="10" fill={dark} opacity=".55" />
          <circle cx="24" cy="25" r="9.5" fill={paper} />
          <circle cx="24" cy="25" r="6.2" fill={ink} />
          <circle cx="22" cy="23" r="2.15" fill="white" opacity=".95" />
          <circle cx="36" cy="17" r="1.9" fill={paper} />
        </>
      ) : kind === "files" ? (
        <>
          <rect
            x="6"
            y="9"
            width="28"
            height="33"
            rx="5"
            fill={light}
            opacity=".47"
            transform="rotate(-12 20 25)"
          />
          <path
            fill={ink}
            d="M17 5h13l10 10v22a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V10a5 5 0 0 1 5-5Z"
          />
          <path d="M30 5v7a3 3 0 0 0 3 3h7" fill={paper} opacity=".82" />
          <path
            d="M19 20h13M19 26h13M19 32h8"
            stroke={paper}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </>
      ) : kind === "slides" ? (
        <>
          <path
            d="M24 32v7m-8 3 8-4 8 4"
            stroke={dark}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <rect x="6" y="9" width="36" height="26" rx="4.5" fill={ink} />
          <rect x="4" y="6" width="40" height="5.5" rx="2.75" fill={light} />
          <path fill={paper} d="M22 15.5v8h8a8 8 0 1 1-8-8Z" />
          <path
            d="M25 13v7.5h7.5A7.5 7.5 0 0 0 25 13Z"
            fill={paper}
            opacity=".77"
          />
        </>
      ) : (
        <>
          <rect
            x="9"
            y="10"
            width="32"
            height="31"
            rx="6"
            transform="rotate(10 25 25)"
            fill={light}
            opacity=".5"
          />
          <rect x="5" y="9" width="34" height="30" rx="6.5" fill={ink} />
          <circle cx="15" cy="18" r="3.6" fill={paper} />
          <path
            d="m7.5 31 6-5a3 3 0 0 1 4 0l3 2.6 5.6-6.3c1.1-1.3 2.6-1.4 3.9-.1l6.6 7V33a3.5 3.5 0 0 1-3.5 3.5H11A3.5 3.5 0 0 1 7.5 33Z"
            fill={paper}
            opacity=".9"
          />
          <path
            d="m37 3 2.6 6.2L46 12l-6.4 2.6L37 21l-2.7-6.4L28 12l6.3-2.8Z"
            fill="#ffc559"
            stroke={paper}
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
