import { useId } from "react";

// A small architectural vignette shared by the welcome and companion views.
export function CampusSkyline() {
  const id = useId();
  const arch = (x: number, y: number, r: number, h: number) =>
    `M${x - r} ${y}v-${h}a${r} ${r} 0 0 1 ${2 * r} 0v${h}z`;
  const steps = (n: number, paint: (i: number) => React.ReactNode) =>
    Array.from({ length: n }, (_, i) => <g key={i}>{paint(i)}</g>);
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 420 180" fill="none">
      <defs>
        <linearGradient id={id + "fade"}>
          <stop stopColor="#fff" stopOpacity="0" />
          <stop offset=".28" stopColor="#fff" />
          <stop offset=".92" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + "bronze"} x2=".32" y2="1">
          <stop stopColor="#efb574" />
          <stop offset="1" stopColor="#d67d4d" />
        </linearGradient>
        <mask id={id + "cut"}>
          <rect width="420" height="180" fill={`url(#${id}fade)`} />
        </mask>
        <pattern
          id={id + "paper"}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="6" cy="6" r=".78" fill="#6f9987" opacity=".46" />
        </pattern>
      </defs>
      <g mask={`url(#${id}cut)`} strokeLinejoin="round" strokeLinecap="round">
        <path
          d="M29 118A120 104 0 0 1 148 14h135a112 110 0 0 1 117 112Z"
          fill={`url(#${id}paper)`}
        />
        <path
          d="M83 138A115 115 0 0 1 312 138m-204 0a90 90 0 0 1 179 0"
          stroke="#78a696"
          strokeDasharray="2 5"
          opacity=".68"
        />
        <circle cx="288" cy="65" r="41" fill={`url(#${id}bronze)`} />
        <g stroke="#ebae75">
          <path d="M288 14V5m20 13 3-7m13 18 6-6m5 24 8-3" />
        </g>
        <path
          d="M0 126 Q60 94 102 92T170 97Q215 112 265 91T335 78Q372 66 420 87V144H0Z"
          fill="#cce0d2"
        />
        <path
          d="M44 119q52-20 95-7t106-1q39-20 62-12c48 6 73-33 113-11v57H22Z"
          fill="#92b9a4"
        />
        <path
          d="M0 137Q39 125 74 122t71-2q85 16 167-4t108-6v38H0Z"
          fill="#447e6e"
        />
        <g stroke="#4b8477" strokeWidth="1.55">
          <path d="M64 71q9 0 13 6 3-7 11-7m-2-17q8 1 11 6 4-6 11-6m216-14q6 0 10 4 1-4 7-5" />
          <path
            d="M96 82h34m154-8h60m-8-5h20m-66-9h32m-193 1h39"
            stroke="#fffff7"
          />
        </g>
        <g stroke="#1b6259" strokeWidth="1.1">
          <path d="M81 143v-34l79-12v46M271 143V98l66 13v32" fill="#f6f0da" />
          <path
            d="m78 108 80-14v6l-80 13zm192-15 70 15v5l-70-13z"
            fill="#27695b"
          />
          <path d="M172 87V65h69v22z" fill="#c0d8c8" />
          <path d="M173 65a33 31 0 0 1 66 0Z" fill="#367a6c" />
          <path
            d="M177 62q2-20 28-28-15 13-14 28z"
            fill="#77a58a"
            stroke="none"
          />
          <path
            d="M205 35q-17 11-15 29m17-29q16 11 15 29m-16-29v29"
            stroke="#b1cbac"
            strokeWidth=".8"
          />
          <path d="M203 33v-7h6v7zm3-7V15" fill="#f9e5b7" />
          <path d="M207 15l15 3-15 5z" fill="#d4814b" stroke="#ad6438" />
          <path d="M168 63h76v5h-76z" fill="#f9f0d8" />
          <path d="M175 68h62v17h-62z" fill="#f5e9c7" />
          {steps(7, (i) => (
            <path d={arch(181 + i * 8.35, 83, 2.2, 9)} fill="#34675b" />
          ))}
          <path d="M107 141v-44h46v44m106 0V97h45v44" fill="#faedcf" />
          <path d="M104 97V90l51-12v19zm153 0V78l50 12v7z" fill="#44816f" />
          <path d="M103 96h207v4H103z" fill="#f9ecce" />
          {steps(3, (i) => (
            <>
              <path d={arch(116 + i * 13, 137, 4, 25)} fill="#518a7b" />
              <path d={arch(269 + i * 13, 137, 4, 25)} fill="#447e6d" />
            </>
          ))}
          <path d="M148 141V87h116v54" fill="#ead8b4" />
          <path d="M145 89v-5l61-15 61 15v5Z" fill="#236356" />
          <path d="m153 85 53-13 53 13z" fill="#faebc9" />
          <circle cx="206" cy="80" r="3.4" fill="#bf7844" />
          <path d="M144 89h124v5H144z" fill="#faf1d8" />
          <path d="M149 95h113v44H149z" fill="#fff4d8" />
          {steps(5, (i) => (
            <g>
              <path d={arch(162 + i * 22, 138, 8, 23)} fill="#276357" />
              <path
                d={arch(163 + i * 22, 138, 5.75, 21)}
                fill="#4f8c7c"
                stroke="none"
              />
              <path
                d={`M${162 + i * 22} 112v26m-6-20h13`}
                stroke="#dce0bd"
                strokeWidth=".7"
              />
              <path d={`M${151 + i * 22} 102h22`} stroke="#cfac75" />
            </g>
          ))}
          <path
            d="M149 137h115v3H149zm-5 3h124v3H144zm-5 3h134v3H139z"
            fill="#f7e5be"
          />
        </g>
        {[
          [77, 25, 1],
          [90, 32, 0],
          [103, 22, 1],
          [118, 13, 0],
          [319, 36, 0],
          [336, 24, 1],
          [348, 41, 0],
          [364, 21, 1],
          [51, 13, 1],
        ].map(([x, h, t]) => (
          <g key={x} transform={`translate(${x} 144)`}>
            <path d={`M0 0v-${h}`} stroke="#274a45" strokeWidth="1.6" />
            <path
              d={`M0-6Q-${h * 0.48}-7 0-${h * 1.42}Q${h * 0.48}-6 0-6Z`}
              fill={t ? "#226355" : "#184e46"}
            />
            <path d={`M0-8v-${h * 0.68}`} stroke="#80ac89" strokeWidth=".85" />
          </g>
        ))}
        <path d="M14 146h392" stroke="#397d6d" strokeWidth="1.3" />
        <path d="M43 149h349l-71 6H111zM97 158h195l-115 5z" fill="#b9d6c8" />
        <path
          d="M113 153h42m-15 8h47m16-6h38m-34 12h40m-42 4h9m64-18h76m-30 6h13M58 150h18"
          stroke="#6c9c8b"
        />
        <path
          d="M187 155h29m28 6h21m-81 3h20"
          stroke="#d79959"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
}
