import type { CSSProperties, ReactNode } from "react";
import "./festival.css";

/** The festival drawings. Scenes and the smaller decorations are both made from these. */

export type ArtProps = { className?: string; style?: CSSProperties };

export const Art = ({ className, style, children, box = "0 0 48 48" }: ArtProps & { children: ReactNode; box?: string }) => (
    <svg viewBox={box} className={className} style={{ display: "block", overflow: "visible", ...style }} aria-hidden="true">
        {children}
    </svg>
);

export const Flame = () => (
    <g className="fest-flame">
        <path d="M24 2c5 8 8 11 8 15a8 8 0 0 1-16 0c0-4 3-7 8-15z" fill="#f59e0b" />
        <path d="M24 10c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z" fill="#fef3c7" />
    </g>
);

export const Diya = (p: ArtProps) => (
    <Art {...p}>
        <circle className="fest-blink" cx="24" cy="15" r="15" fill="#fbbf24" opacity=".25" />
        <path d="M3 27c1 11 10 17 21 17s20-6 21-17z" fill="#c2410c" />
        <ellipse cx="24" cy="27" rx="21" ry="4.5" fill="#ea580c" />
        <ellipse cx="24" cy="27" rx="15" ry="2.6" fill="#7c2d12" />
        {[11, 17.5, 24, 30.5, 37].map((x, i) => (
            <circle key={x} cx={x} cy={35 + (2 - Math.abs(i - 2)) * 1.2} r="1.6" fill="#fde68a" />
        ))}
        <Flame />
    </Art>
);

export const Splat = ({ color, ...p }: ArtProps & { color: string }) => (
    <Art {...p}>
        <g fill={color}>
            <path d="M24 10c5-7 10-2 9 3 6-3 11 2 6 7 7 0 7 8 0 8 4 6-2 11-7 7 0 8-8 8-9 1-5 5-12 0-8-6-8 1-9-7-2-8-5-5 1-11 6-7-1-6 3-9 5-5z" />
            <circle cx="6" cy="10" r="2.6" />
            <circle cx="43" cy="38" r="3" />
            <circle cx="42" cy="7" r="1.8" />
            <circle cx="9" cy="42" r="1.8" />
        </g>
    </Art>
);

export const GulalPot = ({ color, ...p }: ArtProps & { color: string }) => (
    <Art {...p}>
        <path d="M8 24C10 10 18 6 24 6s14 4 16 18z" fill={color} />
        <circle cx="19" cy="15" r="2" fill="#fff" opacity=".5" />
        <circle cx="29" cy="18" r="1.4" fill="#fff" opacity=".5" />
        <path d="M5 25c0 12 8 19 19 19s19-7 19-19z" fill="#b45309" />
        <rect x="3" y="22" width="42" height="6" rx="3" fill="#d97706" />
        <path d="M12 34l4 4 4-4 4 4 4-4 4 4 4-4" fill="none" stroke="#fde68a" strokeWidth="1.6" strokeLinejoin="round" />
    </Art>
);

export const Tree = (p: ArtProps) => (
    <Art {...p}>
        <rect x="21" y="38" width="6" height="8" fill="#92400e" />
        <path d="M24 5l10 13H14z" fill="#22c55e" />
        <path d="M24 13l14 15H10z" fill="#16a34a" />
        <path d="M24 23l18 17H6z" fill="#15803d" />
        <path d="M24 0l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill="#facc15" />
        {[[20, 16, "#f87171"], [28, 24, "#fde047"], [17, 27, "#60a5fa"], [33, 35, "#f87171"], [23, 35, "#fde047"], [13, 37, "#f9a8d4"]].map(([x, y, c], i) => (
            <circle key={i} className="fest-blink" cx={x} cy={y} r="1.9" fill={String(c)} style={{ animationDelay: `${-i * 0.5}s` }} />
        ))}
    </Art>
);

export const SantaHat = (p: ArtProps) => (
    <Art {...p}>
        <path d="M7 34C9 14 22 4 34 9c6 2 9 8 9 14-4-4-7-4-8-2l4 13z" fill="#dc2626" />
        <path d="M30 14c4 1 6 4 5 7" fill="none" stroke="#991b1b" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="3" y="31" width="40" height="10" rx="5" fill="#fff" />
        <circle cx="43" cy="26" r="5" fill="#fff" />
    </Art>
);

export const Snowflake = (p: ArtProps) => (
    <Art {...p}>
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none">
            {[0, 60, 120, 180, 240, 300].map((a) => (
                <path key={a} d="M24 24V4M24 12l-5-5M24 12l5-5" transform={`rotate(${a} 24 24)`} />
            ))}
        </g>
    </Art>
);

/** The Assamese japi: a wide woven hat with red motifs. */
export const Japi = (p: ArtProps) => (
    <Art {...p}>
        <ellipse cx="24" cy="33" rx="23" ry="8" fill="#d6a756" />
        <path d="M2 32C14 26 20 14 24 6c4 8 10 20 22 26-8 7-36 7-44 0z" fill="#efd39a" />
        <path d="M2 32c8 7 36 7 44 0" fill="none" stroke="#b91c1c" strokeWidth="2.4" />
        <path d="M13 26c6 3.500 16 3.500 22 0" fill="none" stroke="#b91c1c" strokeWidth="1.6" />
        <path d="M24 28l3 3.500-3 3.500-3-3.500zM12 29.500l2.600 2-2.600 2.200-2.600-2.200zM36 29.500l2.600 2-2.600 2.200-2.600-2.200z" fill="#b91c1c" />
        <path d="M19 16h10l-5-11z" fill="#b91c1c" />
        <circle cx="24" cy="5" r="2.400" fill="#15803d" />
    </Art>
);

/** Kopou phool, the foxtail orchid worn at Bohag Bihu. */
/** The meji, lit at dawn on Magh Bihu. */
export const Meji = (p: ArtProps) => (
    <Art {...p}>
        <circle className="fest-blink" cx="24" cy="24" r="21" fill="#fb923c" opacity=".25" />
        <g className="fest-flame">
            <path d="M24 1c9 11 14 17 14 26a14 14 0 0 1-28 0c0-6 3-9 6-14 1 4 3 5 4 5 0-6 1-11 4-17z" fill="#f97316" />
            <path d="M24 13c5 7 8 10 8 16a8 8 0 0 1-16 0c0-5 5-8 8-16z" fill="#facc15" />
            <path d="M24 23c3 4 4 5 4 8a4 4 0 0 1-8 0c0-3 2-4 4-8z" fill="#fff7ed" />
        </g>
        <g strokeWidth="4.500" strokeLinecap="round">
            <path d="M8 45L36 35" stroke="#78350f" />
            <path d="M40 45L12 35" stroke="#92400e" />
            <path d="M10 45h28" stroke="#5b2a0a" />
        </g>
    </Art>
);

export const Kite = ({ color, ...p }: ArtProps & { color: string }) => (
    <Art {...p}>
        <path d="M24 34c-6 4 6 6 0 13" fill="none" stroke="#1e2a6b" strokeWidth="1.300" />
        <path d="M24 2l17 16-17 17L7 18z" fill={color} stroke="#1e2a6b" strokeOpacity=".35" strokeWidth="1" />
        <path d="M24 2v33M7 18q17-10 34 0" fill="none" stroke="#1e2a6b" strokeOpacity=".5" strokeWidth="1.200" />
    </Art>
);

export const Chakra = (p: ArtProps) => (
    <Art {...p}>
        <g className="fest-spin" stroke="#1a3a8f" fill="none">
            <circle cx="24" cy="24" r="21" strokeWidth="2.600" />
            {Array.from({ length: 24 }, (_, i) => (
                <path key={i} d="M24 24V4" strokeWidth="1" transform={`rotate(${i * 15} 24 24)`} />
            ))}
            <circle cx="24" cy="24" r="3.500" fill="#1a3a8f" />
        </g>
    </Art>
);

export const Popper = (p: ArtProps) => (
    <Art {...p}>
        <path d="M4 45L16 17c6 1 13 8 15 15z" fill="#facc15" />
        <path d="M9 34l9 6M12.500 25.500l13 9" stroke="#ec4899" strokeWidth="3.500" />
        <ellipse cx="23.500" cy="24.500" rx="4.500" ry="10.500" transform="rotate(-45 23.500 24.500)" fill="#a16207" />
        <path d="M25 20c0-6 5-6 4-13M29 25c6 0 6-6 14-5" fill="none" stroke="#22d3ee" strokeWidth="2.200" strokeLinecap="round" />
        {[[19, 7, "#f472b6"], [36, 8, "#facc15"], [43, 13, "#4ade80"], [38, 28, "#f472b6"], [44, 33, "#a78bfa"], [33, 15, "#fff"]].map(([x, y, c], i) => (
            <circle key={i} className="fest-blink" cx={x} cy={y} r="2.300" fill={String(c)} style={{ animationDelay: `${-i * 0.45}s` }} />
        ))}
    </Art>
);

/** A cracker rocket on its stick, with the fuse burning. */
export const Rocket = (p: ArtProps) => (
    <Art box="0 0 16 48" {...p}>
        <path d="M11 14v33" stroke="#d6a756" strokeWidth="1.600" strokeLinecap="round" />
        <path d="M7 1l6 9H1z" fill="#facc15" />
        <rect x="2" y="10" width="10" height="17" rx="1" fill="#dc2626" />
        <path d="M2 14h10M2 23h10" stroke="#fde68a" strokeWidth="2" />
        <g transform="rotate(180 7 33)">
            <path className="fest-flame" d="M7 26c3 4 4.500 6 4.500 8.500a4.500 4.500 0 0 1-9 0C2.500 32 4 30 7 26z" fill="#fb923c" />
        </g>
    </Art>
);

export const Burst = ({ colors, ...p }: ArtProps & { colors: string[] }) => (
    <Art box="0 0 100 100" {...p}>
        {Array.from({ length: 16 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 22.5} 50 50)`}>
                <path d={i % 2 ? "M50 34V14" : "M50 38V22"} stroke={colors[i % 2]} strokeWidth="2.400" strokeLinecap="round" />
                <circle cx="50" cy={i % 2 ? 6 : 15} r="2.200" fill={colors[2]} />
            </g>
        ))}
        <circle cx="50" cy="50" r="4" fill="#fff" />
    </Art>
);

export const PartyHat = (p: ArtProps) => (
    <Art {...p}>
        <path d="M24 5L42 42c-10 5-26 5-36 0z" fill="#8b5cf6" />
        <path d="M18.500 16.500l14 6M13 28l25 6" stroke="#facc15" strokeWidth="4" />
        <circle cx="24" cy="5" r="5" fill="#ec4899" />
    </Art>
);

/** A jet flying to the right with a trail of coloured smoke, for the Republic Day flypast. */
export const Jet = ({ color, ...p }: ArtProps & { color: string }) => (
    <Art box="0 0 112 16" {...p}>
        {/* a faint edge, so that white smoke shows on a light page */}
        <path d="M4 8h84" fill="none" stroke="#1e2a6b" strokeWidth="7.500" strokeLinecap="round" opacity=".2" />
        <g fill="none" stroke={color} strokeLinecap="round">
            <path d="M4 8h84" strokeWidth="6" opacity=".3" />
            <path d="M34 8h54" strokeWidth="5" opacity=".6" />
            <path d="M62 8h26" strokeWidth="4" />
        </g>
        <path d="M110 8l-9-2-7-5h-3l3 5-5-.500-3-2.500h-2l2 5-2 5h2l3-2.500 5-.500-3 5h3l7-5z" fill="#e2e8f0" stroke="#1e2a6b" strokeWidth="1" strokeLinejoin="round" />
        <path d="M101 7.200l4 .800-4 .800z" fill="#1e2a6b" />
    </Art>
);

/** The Constitution, bound in brown and gold. */
export const Constitution = (p: ArtProps) => (
    <Art {...p}>
        <path d="M12 41h28v4H12a2 2 0 0 1 0-4z" fill="#fef3c7" />
        <path d="M12 3h28v38H12a4 4 0 0 0-4 4V7a4 4 0 0 1 4-4z" fill="#7c2d12" stroke="#fcd34d" strokeWidth="1" />
        <rect x="14" y="7" width="22" height="30" rx="1.500" fill="none" stroke="#fcd34d" strokeWidth="1.200" />
        <path d="M25 11l1.800 4.200 4.500.400-3.400 3 1 4.400-3.900-2.300-3.900 2.300 1-4.400-3.400-3 4.500-.400z" fill="#fcd34d" />
        <path d="M18 28h14M20.500 32h9" stroke="#fcd34d" strokeWidth="1.800" strokeLinecap="round" />
    </Art>
);

/** A saffron, white and green ribbon rosette. */
export const Rosette = (p: ArtProps) => (
    <Art {...p}>
        <path d="M16 28l-6 18 7-3 4 5 4-18z" fill="#ff9933" />
        <path d="M32 28l6 18-7-3-4 5-4-18z" fill="#138808" />
        <circle cx="24" cy="19" r="17" fill="#ff9933" stroke="#fff" strokeWidth="1" />
        <circle cx="24" cy="19" r="12" fill="#fff" />
        <circle cx="24" cy="19" r="7" fill="#138808" />
    </Art>
);
