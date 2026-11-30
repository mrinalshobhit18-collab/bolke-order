/** Grocery shelves behind the shopkeeper: jars, packets, tins, bottles and sacks. */
const COLOURS = ['#3d5a31', '#6b5a2a', '#315357', '#5d3d34', '#44506b', '#586b22']
const colour = (index: number) => COLOURS[index % COLOURS.length]

function Jar({ x, y, index }: { x: number; y: number; index: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="3" y="-62" width="34" height="9" rx="2" fill="#9aa38f" />
      <rect y="-54" width="40" height="54" rx="9" fill="#d7ffe0" opacity="0.12" />
      <rect x="4" y="-34" width="32" height="30" rx="6" fill={colour(index)} />
    </g>
  )
}

function Packet({ x, y, index }: { x: number; y: number; index: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 L3 -58 L9 -63 L15 -58 L21 -63 L27 -58 L33 -63 L37 -58 L40 0 Z" fill={colour(index)} />
      <rect x="9" y="-40" width="22" height="18" rx="2" fill="#efe8d8" opacity="0.55" />
    </g>
  )
}

function Bottle({ x, y, index }: { x: number; y: number; index: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="8" y="-74" width="12" height="16" rx="2" fill="#9aa38f" />
      <path d="M0 0 V-44 Q0 -56 8 -60 H20 Q28 -56 28 -44 V0 Z" fill={colour(index)} />
      <rect x="4" y="-36" width="20" height="18" fill="#efe8d8" opacity="0.45" />
    </g>
  )
}

const ITEMS = [Jar, Packet, Bottle]

export function Shelves({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`shelves ${className}`}
      viewBox="0 0 560 480"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {[98, 202, 306].map((y, row) => (
        <g key={y}>
          {Array.from({ length: 10 }, (_, column) => {
            const Item = ITEMS[(row + Math.floor(column / 3)) % ITEMS.length]!
            return <Item key={column} x={18 + column * 53} y={y} index={row * 2 + column} />
          })}
          <rect x="0" y={y} width="560" height="8" fill="#353c46" />
          <rect x="0" y={y + 8} width="560" height="3" fill="#15181d" />
        </g>
      ))}
      {[26, 112, 396, 484].map((x, index) => (
        <g key={x} transform={`translate(${x} 480)`}>
          <path d="M0 0 C-8 -50 4 -86 14 -96 H52 C64 -86 76 -50 68 0 Z" fill="#6d5c3d" />
          <ellipse cx="33" cy="-96" rx="24" ry="9" fill={colour(index + 1)} />
          <path d="M12 -64 H56" stroke="#b9a57a" strokeWidth="3" strokeDasharray="6 5" />
        </g>
      ))}
    </svg>
  )
}
