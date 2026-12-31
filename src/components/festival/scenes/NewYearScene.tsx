import type { CSSProperties } from "react";
import { Person } from "./Person";
import "./NewYearScene.css";

const GOLD = "#facc15";
const PINK = "#ec4899";
const CYAN = "#22d3ee";
const GREEN = "#4ade80";

const vars = (values: Record<string, string>) => values as CSSProperties;

/** A striped paper hat with a pompom, worn a little to one side. */
const Hat = ({ color, stripe, pompom, tilt }: { color: string; stripe: string; pompom: string; tilt: number }) => (
    <g transform={`rotate(${tilt} 32 22)`}>
        <path d="M21 10.500L32-13 43 10.500Q32 15.500 21 10.500z" fill={color} />
        <path d="M28.300-5l8.600 3.400M24.800 2.500l15 5.400" stroke={stripe} strokeWidth="3.200" />
        <path d="M21 10.500Q32 15.500 43 10.500" stroke={pompom} strokeWidth="2.600" strokeLinecap="round" />
        <circle cx="32" cy="-13" r="3.600" fill={pompom} />
    </g>
);

const FLYING: [number, number][] = [[13, -12], [-15, -7], [8, 17], [-9, 15], [17, 5]];

/** The burning end of a sparkler, around the origin. */
const Sparks = ({ size = 1, delay = 0 }: { size?: number; delay?: number }) => (
    <g transform={`scale(${size})`} strokeLinecap="round">
        {[17, 13.500, 10, 6.500].map((r) => (
            <circle key={r} r={r} fill="#fde047" opacity=".11" />
        ))}
        <path className="fs-ny-rays" d="M0-3V-12M0 3V12M-3 0H-12M3 0H12M2-2L8-8M-2 2L-8 8M-2-2L-8-8M2 2L8 8" stroke="#fef9c3" strokeWidth="1.500" style={{ animationDelay: `${delay}s` }} />
        <path className="fs-ny-rays" d="M1.500-3L5-12M-1.500 3L-5 12M3 1.500L12 5M-3-1.500L-12-5M3-1.500L12-5M-3 1.500L-12 5" stroke="#f59e0b" strokeWidth="1.300" style={{ animationDelay: `${delay - 0.22}s` }} />
        <circle r="3" fill="#fff" />
        {FLYING.map(([dx, dy], i) => (
            <circle key={i} className="fs-ny-spark" r="1.200" fill={i % 2 ? "#fff" : "#fde68a"} style={{ ...vars({ "--dx": `${dx}px`, "--dy": `${dy}px` }), animationDelay: `${delay - i * 0.16}s` }} />
        ))}
    </g>
);

/** Warm light behind a child and on the ground, so that dark hair stands out from the night. */
const Light = ({ left, width, color = "rgba(251,191,36,.38)" }: { left: string; width: number; color?: string }) => (
    <>
        <div className="fest-actor fs-ny-glow" style={{ left, bottom: "4cqh", width: `${width}cqh`, height: "104cqh", background: `radial-gradient(closest-side, ${color}, transparent)` }} />
        <div className="fest-actor" style={{ left, bottom: "-5cqh", width: `${width}cqh`, height: "16cqh", background: "radial-gradient(closest-side, rgba(253,224,71,.5), transparent)" }} />
    </>
);

/** Confetti that has already come down. */
const Litter = ({ left, width }: { left: string; width: number }) => (
    <svg viewBox="0 0 100 10" className="fest-actor" style={{ left, bottom: "0.5cqh", width: `${width}cqh`, overflow: "visible" }} strokeWidth="1.700" aria-hidden="true">
        <path d="M4 7l3-1M38 9l3 .5M71 6l2 1.500" stroke={GOLD} />
        <path d="M15 4l2.500 1M52 8l3-1M88 5l3 1" stroke={PINK} />
        <path d="M26 8l3-.5M62 5l2 1.500M96 9l3-1" stroke={CYAN} />
        <path d="M33 5l2 1.500M79 9l3-.5M9 9.500l2.500-1" stroke={GREEN} />
    </svg>
);

/** A boy jumping for joy. */
const JumpingBoy = ({ left }: { left: string }) => (
    <div className="fest-actor fs-ny-boy" style={{ left, height: "100%", width: "44cqh" }}>
        <Light left="-28cqh" width={100} color="rgba(34,211,238,.26)" />
        <div className="fest-actor fs-ny-shade" style={{ left: "10cqh", bottom: "0.5cqh", width: "24cqh", height: "4cqh", borderRadius: "50%", background: "#000" }} />
        <div className="fest-actor fs-ny-jump" style={{ left: 0 }}>
            <Person
                height="71cqh"
                outfit="shirt"
                top={CYAN}
                bottom="#f8fafc"
                trim={PINK}
                skin="#b97a4b"
                mouth="open"
                beat={0.5}
                leftArm={[152, 122]}
                rightArm={[152, 122]}
                headwear={<Hat color="#f43f5e" stripe={GOLD} pompom="#fff" tilt={9} />}
            />
        </div>
    </div>
);

/** A cracker rocket on its stick; the body stands between y = 14 and y = 42 of the bottle's drawing. */
const CrackerRocket = ({ color, turn = 0 }: { color: string; turn?: number }) => (
    <g transform={`rotate(${turn} 30 66)`}>
        <path d="M30 40v58" stroke="#e7c48a" strokeWidth="2.200" />
        <rect x="23" y="14" width="14" height="28" rx="1.500" fill={color} />
        <path d="M23 19.500h14M23 36.500h14" stroke={GOLD} strokeWidth="3.400" />
        <path d="M30 24l1.500 3 3.300.4-2.400 2.200.7 3.200-3.100-1.700-3.100 1.700.7-3.200-2.400-2.200 3.300-.4z" fill="#fff" />
        <path d="M30 0l9.500 15h-19z" fill={GOLD} />
    </g>
);

/** Three rockets waiting in a glass bottle; the fuse of the middle one is burning at (19, 54). */
const Bottle = () => (
    <svg viewBox="0 0 60 110" className="fest-actor" style={{ left: "48.5cqh", bottom: "2cqh", height: "76cqh", overflow: "visible" }} fill="none" aria-hidden="true">
        <CrackerRocket color="#2563eb" turn={-24} />
        <CrackerRocket color="#16a34a" turn={24} />
        <g className="fs-ny-tremble">
            <CrackerRocket color="#dc2626" />
            <path d="M28 42q0 8-9 12" stroke="#f8fafc" strokeWidth="1.800" strokeLinecap="round" />
        </g>
        <path d="M25 62h10v11q9 5 9 14v17q0 4-4 4H20q-4 0-4-4V87q0-9 9-14z" fill="#6ee7b7" fillOpacity=".55" stroke="#a7f3d0" strokeWidth="1.800" strokeLinejoin="round" />
        <path d="M24 62h12" stroke="#d1fae5" strokeWidth="4" strokeLinecap="round" />
        <path d="M21 87v14" stroke="#fff" strokeOpacity=".8" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
);

/** A boy lighting a rocket at arm's length, with the other hand to his ear. */
const RocketBoy = ({ left }: { left: string }) => (
    <div className="fest-actor fs-ny-rocket" style={{ left, height: "100%", width: "92cqh" }}>
        <Light left="-18cqh" width={118} color="rgba(251,146,60,.34)" />
        <Litter left="0cqh" width={90} />
        <Bottle />
        <Person
            className="fest-actor"
            style={{ left: 0 }}
            height="78cqh"
            outfit="kurta"
            top="#f97316"
            bottom="#fde68a"
            trim="#fff7ed"
            skin="#c98a5b"
            beat={0.8}
            leftArm={[158, 163]}
            rightArm={[70, 71]}
            rightHand={
                <g transform="rotate(78)">
                    <path d="M0 0H20" stroke="#e7c48a" strokeWidth="2" strokeLinecap="round" />
                    <g transform="translate(20 0)">
                        <Sparks size={0.62} />
                    </g>
                </g>
            }
            headwear={<Hat color="#2563eb" stripe={CYAN} pompom={PINK} tilt={8} />}
        />
    </div>
);

/** New Year's Eve: two children in party hats, one jumping for joy and one lighting a rocket from a bottle. */
export function NewYearScene({ wide }: { wide?: boolean }) {
    // in the card they stand at both ends, leaving the middle to the words that the fireworks write
    if (!wide) {
        return (
            <>
                <JumpingBoy left="6cqw" />
                <RocketBoy left="calc(100cqw - 100cqh)" />
            </>
        );
    }
    return (
        <div className="fs-ny-wide">
            <JumpingBoy left="9cqw" />
            <RocketBoy left="max(9cqw + 62cqh, 27cqw)" />
        </div>
    );
}
