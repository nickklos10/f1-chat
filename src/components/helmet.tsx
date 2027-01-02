import { useId } from "react";

// Original team-colour illustrations. Use the race number when available, otherwise archive rank.
export function Helmet({ rank, code }: { rank: number; code: string }) {
  const id = useId().replace(/:/g, "");
  const ref = (key: string) => "url(#" + id + key + ")";
  const shell =
    "M31 115Q39 80 63 56C101 14 175 4 229 27Q285 48 294 111L295 145Q295 180 273 202L254 205Q189 205 150 228L64 242Q20 243 14 228L12 213 36 162Z";
  return (
    <svg className="helmet" aria-hidden viewBox="0 0 330 268">
      <defs>
        <clipPath id={id + "clip"}>
          <path d={shell} />
        </clipPath>
        <radialGradient id={id + "paint"} cx=".38" cy=".12" r=".99">
          <stop stopColor="white" />
          <stop offset=".24" stopColor="var(--team)" />
          <stop offset=".66" stopColor="var(--team)" />
          <stop offset="1" stopColor="#17191e" />
        </radialGradient>
        <linearGradient id={id + "visor"} x2=".18" y2="1">
          <stop stopColor="#12151c" />
          <stop offset=".24" stopColor="#16181f" />
          <stop offset=".46" stopColor="#333940" />
          <stop offset=".55" stopColor="#06070a" />
          <stop offset=".85" stopColor="#0f1119" />
          <stop offset="1" stopColor="#49545d" />
        </linearGradient>
        <linearGradient id={id + "sun"}>
          <stop stopColor="#c0e0ff" stopOpacity="0" />
          <stop offset=".12" stopColor="#fff" stopOpacity=".45" />
          <stop offset=".24" stopColor="#cfedff" stopOpacity=".04" />
          <stop offset=".52" stopColor="#090a15" stopOpacity=".5" />
          <stop offset=".76" stopColor="white" stopOpacity=".05" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id={id + "shade"} x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".14" />
          <stop offset=".3" stopColor="#fff" stopOpacity="0" />
          <stop offset=".8" stopColor="#010407" stopOpacity=".2" />
          <stop offset=".98" stopColor="#010407" stopOpacity=".77" />
        </linearGradient>
        <linearGradient id={id + "trim"} x2=".1" y2=".95">
          <stop stopColor="#fff" />
          <stop offset=".45" stopColor="#64666c" />
          <stop offset=".5" stopColor="#18191b" />
          <stop offset=".8" stopColor="#a8abb0" />
          <stop offset="1" stopColor="#191c20" />
        </linearGradient>
        <pattern
          id={id + "carbon"}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(35)"
        >
          <path fill="#0c0f14" d="M0 0h6v6H0z" />
          <path fill="#252831" d="M0 0h3v3H0zM3 3h3v3H3z" />
        </pattern>
      </defs>
      <path
        fill="#0c0d11"
        stroke="#555"
        d="M19 226Q37 249 117 234L196 203 262 197 266 208 195 219 123 243Q44 258 19 237Z"
      />
      <path fill={ref("paint")} stroke="#ddd" strokeWidth=".7" d={shell} />
      <g clipPath={ref("clip")}>
        <path
          fill="#101118"
          d="M8 117L119 46Q186 23 331 17L307 97 196 94 110 147 158 164 310 125 291 212 128 221 12 230 64 204 106 190Z"
        />
        <path
          fill={ref("carbon")}
          opacity=".7"
          d="M140 170L310 130 290 213 90 225Z"
        />
        <path fill="white" d="M54 88Q148 46 258 48L250 54Q167 49 54 96Z" />
        <path
          fill="var(--team)"
          d="M96 82Q208 48 263 59L299 88 250 78 162 87Z"
        />
        <path
          fill="white"
          d="M139 171L314 120 317 132 226 161 181 183 103 209 13 219 116 192Z"
        />
        <path
          fill="var(--team)"
          d="M114 211L192 186 225 164 301 142 318 158 245 173 199 198Z"
        />
        <path fill="#f9f9f9" d="M83 232L191 207 282 190 295 202 164 220Z" />
        <path
          fill="#101118"
          d="M10 193L90 187 64 200 11 204ZM241 110L299 90 300 97 248 115Z"
        />
        <path
          stroke="#000"
          opacity=".65"
          fill="none"
          d="M68 240L76 224 151 182 161 161 167 91 94 91M138 22L157 35 132 52 147 65"
        />
        <path fill="#15171b" d="M58 61L104 33 143 23 117 45Z" />
        <path
          d="M78 53L110 35 128 31 111 41Z"
          fill="#060608"
          stroke="#93979c"
        />
        <text
          x="209"
          y="146"
          transform="rotate(-13 209 146) skewX(-6)"
          fill="#12141a"
          fontSize="63"
          fontWeight="800"
          fontFamily="Barlow Condensed, sans-serif"
        >
          {String(rank).padStart(2, "0")}
        </text>
        <path d={shell} fill={ref("shade")} />
        <path d={shell} fill={ref("sun")} />
        <path
          fill="none"
          stroke="white"
          strokeWidth="2"
          opacity=".6"
          d="M54 71C103 15 182 3 239 35M291 103Q291 159 270 175"
        />
        <path
          fill="white"
          opacity=".55"
          d="M70 68Q127 20 204 23C167 18 113 23 70 68M201 25L215 28 241 48 228 43ZM15 212L18 224 86 218 21 220Z"
        />
        <path fill="#05070b" opacity=".9" d="M22 194L32 176 52 175 42 191Z" />
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            d={"M" + (30 + i * 5) + " 179l-5 11"}
            stroke="#717378"
            strokeWidth="1.6"
          />
        ))}
      </g>
      <path
        d="M263 60L306 78Q315 94 313 135L293 155 288 108Z"
        fill={ref("visor")}
        stroke="#8d9097"
      />
      <path
        d="M288 84L308 89 313 117 298 126Z"
        fill="var(--team)"
        opacity=".7"
      />
      <path
        d="M33 105Q48 91 127 72L176 67Q207 79 206 111L186 140 166 147 143 165Q68 182 26 167L21 140Z"
        fill="#0b0c0e"
        stroke="#0a090b"
        strokeWidth="5"
      />
      <path
        d="M29 111Q63 92 134 76L169 71 195 90 190 132 150 148 136 162Q56 177 25 162L20 146Z"
        fill={ref("visor")}
        stroke="#62676c"
        strokeWidth="1.3"
      />
      <path
        d="M26 124Q63 102 169 90L153 144Q97 126 19 149Z"
        fill={ref("sun")}
      />
      <path
        d="M24 125Q60 103 151 95L143 100Q56 109 26 130ZM41 165L103 163 68 166Z"
        fill="#eaeef5"
        opacity=".55"
      />
      <path
        d="M34 104Q93 74 171 68L164 85Q95 89 27 118Z"
        fill="#11141a"
        stroke="#73767c"
        strokeWidth=".8"
      />
      <text
        transform="translate(68 101) rotate(-13) skewX(-13)"
        fontFamily="Archivo Variable, sans-serif"
        letterSpacing="3"
        fontSize="14"
        fontWeight="900"
        fill="white"
      >
        {code}
      </text>
      <path
        d="M151 83L181 78 201 96 191 127 159 140 144 129Z"
        fill={ref("carbon")}
        stroke="#86888e"
      />
      {[
        [175, 106, 13],
        [156, 128, 4],
        [246, 174, 7],
        [63, 157, 3],
      ].map(([x, y, r]) => (
        <g key={x}>
          <circle
            cx={x}
            cy={y}
            r={r}
            fill={ref("trim")}
            stroke="#101116"
            strokeWidth="2"
          />
          <circle cx={x} cy={y} r={r * 0.44} fill="#191b20" stroke="#a2a3a5" />
        </g>
      ))}
      <path
        d="M17 222Q50 232 143 214L129 226Q43 246 18 234Z"
        fill="#0b0b0d"
        stroke="#56575a"
      />
      <path d="M28 230L75 230 108 225 75 234 30 234Z" fill="var(--team)" />
    </svg>
  );
}
