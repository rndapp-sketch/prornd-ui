import type { CSSProperties, ReactNode } from "react";
import { Person } from "./Person";
import "../festival.css";
import "./MaghBihuScene.css";

const RED = "#c1121f";

/** A tongue of flame standing on (x, y), `w` to each side and `h` high, with its tip `lean` to the side. */
const tongue = (x: number, y: number, w: number, h: number, lean = 0) =>
    `M${x - w} ${y}C${x - w * 1.3} ${y - h * 0.38} ${x - w * 0.1 + lean} ${y - h * 0.5} ${x + lean} ${y - h}` +
    `C${x + w * 0.35 + lean} ${y - h * 0.62} ${x + w * 1.35} ${y - h * 0.42} ${x + w} ${y}Q${x} ${y + w * 0.4} ${x - w} ${y}z`;

type Tongue = [x: number, y: number, w: number, h: number, lean: number, color: string];

const BEHIND: Tongue[] = [
    [34, 108, 20, 84, 2, "#c2330c"],
    [66, 108, 20, 88, -3, "#c2330c"],
    [50, 108, 26, 97, 1, "#dc4a10"],
    [26, 110, 14, 64, -4, "#ea580c"],
    [74, 110, 14, 68, 4, "#ea580c"],
    [36, 110, 15, 72, -2, "#fb8a1e"],
    [64, 110, 15, 76, 3, "#fb8a1e"],
];
const IN_FRONT: Tongue[] = [
    [25, 111, 11, 42, -3, "#f97316"],
    [75, 111, 11, 46, 3, "#f97316"],
    [50, 111, 17, 52, 2, "#f97316"],
    [37, 111, 10, 38, -2, "#fbbf24"],
    [63, 111, 10, 40, 2, "#fbbf24"],
    [25, 111, 6.500, 25, -1, "#fde047"],
    [75, 111, 6.500, 27, 1, "#fde047"],
    [50, 111, 10, 34, 0, "#fde047"],
    [50, 111, 5.500, 19, 0, "#fffbe0"],
];

const Flames = ({ tongues, from }: { tongues: Tongue[]; from: number }) =>
    tongues.map(([x, y, w, h, lean, color], i) => (
        <path
            key={i} className="fs-magh-flame" d={tongue(x, y, w, h, lean)} fill={color}
            style={{ transformOrigin: `${x}px ${y}px`, animationDuration: `${1 + ((from + i) % 4) * 0.2}s`, animationDelay: `${-(from + i) * 0.37}s` }}
        />
    ));

/** The meji: a tall cone of bamboo, thatch and logs, burning before dawn, with embers rising from it. */
function Bonfire() {
    return (
        <svg viewBox="0 0 100 120" style={{ display: "block", overflow: "visible", height: "95cqh" }} aria-hidden="true" fill="none">
            <Flames tongues={BEHIND} from={0} />
            {/* bamboo poles, tied together near the top, where their tips fan out */}
            <g strokeLinecap="round">
                {[18, 28, 39, 50, 61, 72, 82].map((x, i) => (
                    <path key={x} d={`M${x} 113L50 33L${50 + (50 - x) * 0.4} ${14 + Math.abs(i - 3) * 1.500}`} stroke={i % 2 ? "#7a4a1c" : "#b98a3e"} strokeWidth="3.200" />
                ))}
            </g>
            {/* thatch in three layers */}
            <path d="M31 80l19-10 19 10 6 19-5-4-5 5-5-5-5 5-5-5-5 5-5-5-5 5-5-5-5 4z" fill="#a8631b" />
            <path d="M36 60l14-9 14 9 6 19-5-3-5 4-5-4-5 4-5-4-5 4-5-4-5 3z" fill="#c07d28" />
            <path d="M42 40l8-6 8 6 6 19-5-3-4.500 4-4.500-4-4.500 4-4.500-4-5 3z" fill="#d99b3d" />
            <path d="M44 34.500h12M39 55l3-9M50 53V42M61 55l-3-9M35 75l3-10M50 73V62M65 75l-3-10" stroke="#7a4413" strokeWidth="1.600" strokeLinecap="round" />
            <path d="M43.500 32q6.500 3 13 0" stroke={RED} strokeWidth="2.400" />
            <Flames tongues={IN_FRONT} from={7} />
            {/* logs at the foot, in front of the flames */}
            <g strokeLinecap="round">
                <path d="M17 108L58 115M83 108L42 115" stroke="#5b2f12" strokeWidth="7" />
                <path d="M23 115.500h54" stroke="#7f4a1f" strokeWidth="8" />
                <path d="M32 114h14M54 117h14" stroke="#5b2f12" strokeWidth="1.300" />
            </g>
            {[[17, 108], [83, 108], [21, 115.5], [79, 115.5]].map(([x, y]) => (
                <g key={x}>
                    <circle cx={x} cy={y} r="4.200" fill="#e0aa6c" stroke="#5b2f12" strokeWidth="1" />
                    <circle cx={x} cy={y} r="1.700" fill="#b97f45" />
                </g>
            ))}
            {[[44, 30, -5], [57, 24, 6], [30, 52, -6], [70, 48, 7]].map(([x, y, dx], i) => (
                <path key={x} className="fs-magh-lick" d={tongue(x, y, 4, 14)} fill={i % 2 ? "#facc15" : "#fb923c"} style={{ "--dx": `${dx}px`, transformOrigin: `${x}px ${y}px`, animationDelay: `${-i * 0.43}s` } as CSSProperties} />
            ))}
            {[[36, 70, -9], [48, 60, 7], [60, 72, 10], [42, 52, -12], [66, 60, 14], [54, 78, -8], [30, 80, -14]].map(([x, y, dx], i) => (
                <circle
                    key={x} className="fs-magh-ember" cx={x} cy={y} r={i % 3 ? 1.300 : 1.800} fill={i % 2 ? "#fde047" : "#fdba74"}
                    style={{ "--dx": `${dx}px`, "--rest-y": `${-26 - (i % 4) * 7}px`, animationDuration: `${2.4 + (i % 4) * 0.4}s`, animationDelay: `${-i * 0.71}s` } as CSSProperties}
                />
            ))}
        </svg>
    );
}

/** A bhelaghar: the hut of bamboo and hay put up in the fields for the night of the feast. */
const Bhelaghar = ({ className = "", style }: { className?: string; style: CSSProperties }) => (
    <svg viewBox="0 0 90 74" className={`fest-actor ${className}`} style={{ height: "60cqh", overflow: "visible", ...style }} aria-hidden="true" fill="none">
        <path d="M14 36h62v37H14z" fill="#a8732f" />
        <path d="M20 38v35M26 38v35M32 38v35M60 38v35M66 38v35M72 38v35M14 50h22M54 50h22M14 62h22M54 62h22" stroke="#7a4d1c" strokeWidth="1.400" />
        <path d="M35 73V50q10-9 20 0v23z" fill="#fbbf24" />
        <path d="M39 73V53q6-5 12 0v20z" fill="#fde68a" />
        <path d="M14 36v38M76 36v38M35 48v26M55 48v26" stroke="#d6a756" strokeWidth="2.600" strokeLinecap="round" />
        <path d="M45 3Q33 28 2 42l4 4 6-3 5 4 6-4 5 4 6-4 5 4 6-4 6 4 5-4 6 4 5-4 6 4 5-4 6 3 4-4Q57 28 45 3z" fill="#d6a14a" />
        <path d="M45 10Q38 26 22 36M45 10q7 16 23 26M45 14v22M42 22q-4 9-11 15M48 22q4 9 11 15" stroke="#9c6a24" strokeWidth="1.500" strokeLinecap="round" />
        <path d="M39-2l9 15M51-2l-9 15" stroke="#8f5a22" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
);

/** A warm shawl round the shoulders. */
const Shawl = ({ color, border }: { color: string; border: string }) => (
    <g>
        <path d="M19 42q2-5 8-5.500h10q6 .500 8 5.500l2.500 24q-15.500 5.500-31 0z" fill={color} />
        <path d="M37 36.500Q35 50 19 58" stroke={border} strokeWidth="2.200" />
        <path d="M16.800 63.500q15.200 5.500 30.400 0" stroke={border} strokeWidth="2.600" />
    </g>
);

/** A gamosa round the neck: white cloth, red woven ends. */
const Gamosa = () => (
    <g>
        <path d="M24 36.500q8 6 16 0l1.500 4q-9.500 7-19 0z" fill="#fff" stroke={RED} strokeWidth="1" />
        <path d="M35 41h7l1 19h-7z" fill="#fff" />
        <path d="M35.700 53h7M36 56.500h7M35 41.500l1 18.500M42 41.500l1 18.500" stroke={RED} strokeWidth="1.500" />
    </g>
);

/** A woollen cap with a bobble. */
const WoolCap = ({ color, band }: { color: string; band: string }) => (
    <g>
        <path d="M17.500 17C17 5 25 2 32 2s15 3 14.500 15z" fill={color} />
        <path d="M17.500 16.500q14.500-6.500 29 0" stroke={band} strokeWidth="5" strokeLinecap="round" />
        <circle cx="32" cy="1.500" r="4" fill={band} />
    </g>
);

/** A brass plate of til pitha (rice cakes rolled round black sesame) and laru (sweet balls). */
const PithaPlate = () => (
    <g strokeLinecap="round">
        {[[17, 55, "#a35a22"], [24.500, 55, "#fff6e0"], [21, 49, "#5b3420"]].map(([x, y, color]) => (
            <g key={x}>
                <circle cx={x} cy={y} r="3.900" fill={String(color)} />
                <circle cx={Number(x) - 1.200} cy={Number(y) - 1.300} r="1" fill="#fff" opacity=".6" />
            </g>
        ))}
        {[[32, 55.500], [41, 55.500], [36.500, 50.500]].map(([x, y]) => (
            <g key={x}>
                <path d={`M${x} ${y}l7-2`} stroke="#c79a62" strokeWidth="6" />
                <path d={`M${x} ${y}l7-2`} stroke="#fffaf0" strokeWidth="4.600" />
                <path d={`M${x + 7} ${y - 2}h.100`} stroke="#3f2416" strokeWidth="2.200" />
            </g>
        ))}
        <path d="M11 58.500h42q-4 8-21 8t-21-8z" fill="#d99b2b" />
        <path d="M11 58.500h42" stroke="#fde68a" strokeWidth="2.600" />
        {[49, 53].map((x, i) => (
            <path key={x} className="fs-magh-steam" d={`M${x} ${48 - i * 3}q-3-3 0-5.500t0-5.500`} stroke="#fff" strokeWidth="1.500" style={{ animationDelay: `${-i * 1.2}s` }} />
        ))}
    </g>
);

/** The fingers of a hand held out to the fire. */
const Fingers = ({ skin }: { skin: string }) => <path d="M-2.200 2l-1 4M0 2v5M2.200 2l1 4" stroke={skin} strokeWidth="2" strokeLinecap="round" />;

/** Both arms held out to the fire, which is on the right or on the left of the person. */
const warming = (fire: "left" | "right", skin: string) => {
    const near: [number, number] = [74, 84];
    const far: [number, number] = [-62, -72];
    const hands = { leftHand: <Fingers skin={skin} />, rightHand: <Fingers skin={skin} />, skin, beat: 1.2 };
    return fire === "right" ? { ...hands, leftArm: far, rightArm: near } : { ...hands, leftArm: near, rightArm: far };
};

/** An elder in an eri shawl, warming his hands. */
const Elder = () => (
    <Person
        height="92cqh" outfit="dhoti" top="#e8d3a8" bottom="#fff" trim={RED} hairColor="#e5e7eb" {...warming("right", "#b97a4c")}
        front={<><Shawl color="#e8d3a8" border="#8a3b12" /><Gamosa /></>}
        headwear={
            <g>
                <path d="M25.500 28.500q3-3 6.500-.500 3.500-2.500 6.500.500-2.500 3-6.500 1.300-4 1.700-6.500-1.300z" fill="#f3f4f6" />
                <path d="M23.500 19.500q3-2 5.500-.500M35 19q2.500-1.500 5.500.500" stroke="#e5e7eb" strokeWidth="1.800" strokeLinecap="round" />
                <path d="M22.500 24a4 4 0 1 0 8 0 4 4 0 1 0-8 0M33.500 24a4 4 0 1 0 8 0 4 4 0 1 0-8 0M30.500 23.500h3" stroke="#4b3621" strokeWidth="1.100" />
            </g>
        }
    />
);

/** Stands somebody `x` cqh to the right of the middle of the fire. */
const At = ({ x, className = "", children }: { x: number; className?: string; children: ReactNode }) => (
    <div className={`fs-magh-at ${className}`} style={{ "--x": `${x}cqh` } as CSSProperties}>
        <div>{children}</div>
    </div>
);

/** Stars in the gaps between the people: cqh from the fire, cqh from the top. */
const STARS = [[-216, 14], [-178, 24], [-172, 7], [-112, 9], [-46, 11], [41, 9], [106, 12], [168, 8], [226, 14]];

/** Magh Bihu: before dawn the meji burns, and children and an elder stand round it with pitha and laru. */
export function MaghBihuScene({ wide }: { wide?: boolean }) {
    return (
        <div className={`fs-magh-scene ${wide ? "fs-magh-wide" : ""}`}>
            {STARS.map(([x, y], i) => (
                <svg key={x} viewBox="0 0 10 10" className="fest-blink fs-magh-star" style={{ "--x": `${x}cqh`, top: `${y}cqh`, height: i % 2 ? "3.5cqh" : "5.5cqh", animationDelay: `${-i * 0.6}s` } as CSSProperties} aria-hidden="true">
                    <path d="M5 0l1.200 3.800L10 5 6.200 6.200 5 10 3.800 6.200 0 5l3.800-1.200z" fill="#fef3c7" />
                </svg>
            ))}
            <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="fest-actor fs-magh-ground" style={{ left: 0, height: "34cqh" }} aria-hidden="true">
                <path d="M0 10C14 2 24 12 38 8S62 4 74 14s18 8 26 16H0z" fill={wide ? "#6b4636" : "#3b1f4a"} />
                <path d="M0 19C20 13 36 20 56 18s30 4 44 12H0z" fill="#4a2a26" />
            </svg>
            <Bhelaghar className={wide ? "fs-magh-large" : ""} style={wide ? { left: "calc(var(--fire) - 238cqh)", bottom: "9cqh" } : { left: "1cqh", bottom: "9cqh" }} />

            <div className="fs-magh-at" style={{ "--x": "0cqh", bottom: "-55cqh" } as CSSProperties}>
                <div>
                    <div className="fs-magh-glow" style={{ width: "230cqh", height: "210cqh", background: "radial-gradient(closest-side, rgba(253,186,116,0.6), rgba(249,115,22,0.32) 45%, rgba(249,115,22,0))" }} />
                </div>
            </div>
            <div className="fs-magh-at" style={{ "--x": "0cqh", bottom: "-6cqh" } as CSSProperties}>
                <div>
                    <div className="fs-magh-glow" style={{ width: "200cqh", height: "30cqh", background: "radial-gradient(closest-side, rgba(254,215,120,0.85), rgba(249,115,22,0.4) 55%, rgba(249,115,22,0))" }} />
                </div>
            </div>
            <At x={0}><Bonfire /></At>

            <At x={-142} className="fs-magh-medium">
                <Person
                    height="82cqh" outfit="mekhela" top="#f6dfa8" bottom="#e7b95a" trim="#15803d" skin="#d49a6a" hair="plaits" hairColor="#4a2b1a" bindi mouth="open" beat={1.2}
                    leftArm={[-12, -12]} rightArm={[-12, -12]} front={<Shawl color="#be185d" border="#fde68a" />} headwear={<PithaPlate />}
                />
            </At>
            <At x={-78}><Elder /></At>
            <At x={74}>
                <Person
                    height="77cqh" outfit="kurta" top="#2563eb" bottom="#fef3c7" trim="#fde68a" {...warming("left", "#c98a5b")} offset={0.5}
                    front={<Gamosa />} headwear={<WoolCap color="#dc2626" band="#fde68a" />}
                />
            </At>
            <At x={138} className="fs-magh-medium">
                <Person
                    height="80cqh" outfit="frock" top="#facc15" bottom="#dc2626" trim="#dc2626" skin="#b97a4c" hair="plaits" hairColor="#3d2417" mouth="open" legs="dance" className="fs-magh-dance" beat={0.6}
                    leftArm={[112, 148]} rightArm={[148, 112]} front={<Gamosa />} headwear={<WoolCap color="#0d9488" band="#fef3c7" />}
                />
            </At>
            <At x={200} className="fs-magh-large">
                <Person
                    height="84cqh" outfit="dhoti" top="#0f766e" bottom="#fff" trim={RED} mouth="open" legs="dance" className="fs-magh-dance" beat={0.6}
                    leftArm={[36, -22]} rightArm={[36, -22]} front={<Shawl color="#0f766e" border="#fde68a" />} headwear={<WoolCap color="#ea580c" band="#fef3c7" />}
                />
            </At>
        </div>
    );
}
