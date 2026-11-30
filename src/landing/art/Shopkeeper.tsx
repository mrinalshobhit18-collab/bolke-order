/**
 * The page's one character. Every pose shares the same head, kurta, waistcoat
 * and gamchha, so that he is recognisably the same person in each section.
 * Only the arms and the expression change.
 */
export type Pose = 'welcome' | 'worried' | 'happy'

const SKIN = '#c4845c'
const SKIN_SHADE = '#a96c47'
const HAIR = '#17120f'
const KURTA = '#efe8d8'
const KURTA_SHADE = '#d6cdb8'
const COAT = '#2c333d'
const COAT_SHADE = '#222831'
const LIME = '#b6ff2e'

/** A sleeve: shoulder, elbow, wrist. */
function Sleeve({ d }: { d: string }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={KURTA_SHADE} strokeWidth="50" />
      <path d={d} stroke={KURTA} strokeWidth="43" />
    </g>
  )
}

function OpenHand({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`} fill={SKIN}>
      <ellipse rx="18" ry="21" />
      <g stroke={SKIN} strokeWidth="9" strokeLinecap="round">
        <path d="M-10 -12 L-14 -34" />
        <path d="M-1 -16 L-2 -41" />
        <path d="M8 -14 L11 -37" />
        <path d="M14 -2 L27 -17" />
      </g>
    </g>
  )
}

function PhoneInHand() {
  return (
    <g transform="translate(335 262) rotate(9)">
      <rect x="-30" y="-62" width="62" height="112" rx="10" fill="#07090b" stroke={LIME} strokeWidth="3" />
      <rect x="-22" y="-50" width="46" height="9" rx="2" fill="#2f3a33" />
      <rect x="-22" y="-34" width="46" height="17" rx="3" fill="#143522" />
      <rect x="-22" y="-12" width="46" height="17" rx="3" fill="#143522" />
      <rect x="-22" y="10" width="46" height="17" rx="3" fill="#3a300a" />
      <circle cx="1" cy="39" r="7" fill={LIME} />
      <ellipse cx="-22" cy="38" rx="17" ry="20" fill={SKIN} />
      <path d="M-22 26 q22 -4 24 8" stroke={SKIN} strokeWidth="11" fill="none" strokeLinecap="round" />
    </g>
  )
}

function Slips() {
  return (
    <g transform="translate(292 338)">
      {[
        { x: -12, y: -42, turn: -17 },
        { x: 16, y: -48, turn: 6 },
        { x: 40, y: -34, turn: 23 },
      ].map((slip) => (
        <g key={slip.turn} transform={`translate(${slip.x} ${slip.y}) rotate(${slip.turn})`}>
          <rect x="-22" y="-34" width="44" height="68" rx="2" fill="#fbf6e6" />
          <path
            d="M-14 -22 h27 M-14 -10 h20 M-14 2 h25 M-14 14 h16"
            stroke="#6d6757"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
      ))}
      <ellipse cx="6" cy="4" rx="21" ry="18" fill={SKIN} />
    </g>
  )
}

function Arms({ pose }: { pose: Pose }) {
  if (pose === 'welcome') {
    return (
      <>
        <Sleeve d="M120 270 L58 340 L46 266" />
        <OpenHand x={45} y={240} />
        <Sleeve d="M282 268 L330 350 L326 300" />
        <PhoneInHand />
      </>
    )
  }
  if (pose === 'worried') {
    return (
      <>
        {/* One hand to the forehead, the other full of paper. */}
        <Sleeve d="M118 268 L66 300 L122 174" />
        <ellipse cx="134" cy="150" rx="21" ry="17" fill={SKIN} transform="rotate(-28 134 150)" />
        <Sleeve d="M282 268 L332 366 L288 346" />
        <Slips />
      </>
    )
  }
  return (
    <>
      <Sleeve d="M118 268 L88 372 L132 398" />
      <ellipse cx="142" cy="402" rx="19" ry="16" fill={SKIN} />
      <Sleeve d="M282 268 L336 334 L330 266" />
      {/* Thumbs up. */}
      <g transform="translate(328 244)" fill={SKIN}>
        <rect x="-20" y="-10" width="40" height="32" rx="12" />
        <path d="M-6 -6 L-8 -34" stroke={SKIN} strokeWidth="14" strokeLinecap="round" />
        <path d="M-12 2 h28 M-12 12 h28" stroke={SKIN_SHADE} strokeWidth="2" strokeLinecap="round" />
      </g>
    </>
  )
}

function Face({ pose }: { pose: Pose }) {
  const worried = pose === 'worried'
  return (
    <g>
      <ellipse cx="141" cy="149" rx="13" ry="18" fill={SKIN} />
      <ellipse cx="259" cy="149" rx="13" ry="18" fill={SKIN} />
      <path
        d="M142 126 C142 82 168 66 200 66 C232 66 258 82 258 126 L256 156 C252 195 228 218 200 218 C172 218 148 195 144 156 Z"
        fill={SKIN}
      />
      {/* Hair, with a side parting and greying temples. */}
      <path
        d="M140 134 C128 76 164 48 204 50 C248 50 274 78 260 136 C256 112 250 100 242 93 C220 104 188 102 172 88 C156 98 146 112 140 134 Z"
        fill={HAIR}
      />
      <path d="M172 88 C178 70 196 58 220 57" stroke="#3a2f29" strokeWidth="3" fill="none" />
      <path d="M143 127 q2 13 6 20 M257 127 q-2 13 -6 20" stroke="#77716c" strokeWidth="5" strokeLinecap="round" />

      <g stroke={HAIR} strokeWidth="5.5" strokeLinecap="round" fill="none">
        {worried ? (
          <path d="M161 129 L187 120 M213 120 L239 129" />
        ) : (
          <path d="M161 124 Q174 117 187 123 M213 123 Q226 117 239 124" />
        )}
      </g>

      {pose === 'happy' ? (
        <path d="M165 141 Q175 132 185 141 M215 141 Q225 132 235 141" stroke={HAIR} strokeWidth="5" fill="none" strokeLinecap="round" />
      ) : (
        <g className="blink">
          <ellipse cx="175" cy="140" rx="5.5" ry="6.5" fill={HAIR} />
          <ellipse cx="225" cy="140" rx="5.5" ry="6.5" fill={HAIR} />
          <circle cx="177" cy="138" r="1.8" fill="#fff" />
          <circle cx="227" cy="138" r="1.8" fill="#fff" />
        </g>
      )}

      <path d="M201 142 Q197 160 192 166 Q199 171 209 167" stroke={SKIN_SHADE} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <circle cx="162" cy="166" r="9" fill="#d4795c" opacity="0.35" />
      <circle cx="238" cy="166" r="9" fill="#d4795c" opacity="0.35" />

      {worried ? (
        <path d="M185 197 Q200 188 215 197" stroke="#5d2a20" strokeWidth="5" fill="none" strokeLinecap="round" />
      ) : (
        <>
          <path d="M180 188 Q200 212 220 188 Q200 195 180 188 Z" fill="#5d2a20" />
          <path d="M185 190 Q200 197 215 190 L213 193 Q200 200 187 193 Z" fill="#fff" />
        </>
      )}
      <path
        d="M200 175 C188 167 170 174 164 186 C176 188 190 187 200 181 C210 187 224 188 236 186 C230 174 212 167 200 175 Z"
        fill={HAIR}
      />
      {worried && (
        <path d="M267 106 q11 17 0 23 q-11 -6 0 -23 Z" fill="#9fd8ff" />
      )}
    </g>
  )
}

export function Shopkeeper({
  pose,
  title,
  className = '',
}: {
  pose: Pose
  title: string
  className?: string
}) {
  return (
    <svg
      className={`shopkeeper ${className}`}
      viewBox="0 0 400 480"
      role="img"
      aria-label={title}
    >
      {/* Neck, then the kurta over it. */}
      <path d="M178 196 h44 v46 q-22 16 -44 0 Z" fill={SKIN_SHADE} />
      <path
        d="M96 480 L100 318 C102 266 126 241 172 232 L200 244 L228 232 C274 241 298 266 300 318 L304 480 Z"
        fill={KURTA}
      />
      <path d="M200 244 V330" stroke={KURTA_SHADE} strokeWidth="3" />
      {[262, 286, 310].map((y) => (
        <circle key={y} cx="200" cy={y} r="3.5" fill="#8d8470" />
      ))}
      <path d="M172 232 L200 246 L228 232" stroke={KURTA_SHADE} strokeWidth="7" fill="none" strokeLinejoin="round" />

      {/* Waistcoat. */}
      <path d="M106 480 L110 312 C112 272 130 250 164 238 L190 330 L190 480 Z" fill={COAT} />
      <path d="M294 480 L290 312 C288 272 270 250 236 238 L210 330 L210 480 Z" fill={COAT_SHADE} />
      <path d="M164 238 L190 330 V480 M236 238 L210 330 V480" stroke={LIME} strokeWidth="2.5" fill="none" />
      {[350, 384, 418].map((y) => (
        <circle key={y} cx="182" cy={y} r="4" fill={LIME} />
      ))}
      <path d="M232 372 h40" stroke={LIME} strokeWidth="2.5" />

      {/* Gamchha over one shoulder. */}
      <path d="M124 262 C132 246 150 237 170 234 L166 252 L146 392 L110 386 Z" fill="#8fd11b" />
      <path d="M136 262 L120 387 M154 248 L134 390" stroke="#dfff9e" strokeWidth="4" />
      <path d="M112 386 l-2 16 M121 388 l-2 16 M130 389 l-1 16 M139 391 l-1 16" stroke="#8fd11b" strokeWidth="3" strokeLinecap="round" />

      <Face pose={pose} />
      <Arms pose={pose} />
    </svg>
  )
}
