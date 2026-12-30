import type { CSSProperties } from "react";
import "../festival.css";
import "./DiwaliScene.css";
import { Person } from "./Person";

/** A living flame, 9 wide and 18 high, standing on the wick at (0, 0). */
function Flame() {
    return (
        <g className="fest-flame">
            <path d="M0-19c4 6 6 9 6 13A6 6 0 0 1-6-6c0-4 2-7 6-13z" fill="#fb923c" />
            <path d="M0-14c3 4 4 6 4 9A4 4 0 0 1-4-5c0-3 1-5 4-9z" fill="#fde047" />
            <path d="M0-8c1.500 2 2 3 2 4.500a2 2 0 0 1-4 0C-2-5-1.500-6 0-8z" fill="#fffbeb" />
        </g>
    );
}

/** Percent of the stage width, height above the ground and seconds before it is lit; `spare` ones are left out on a phone, `second` ones in any small window. */
interface LampProps { x: number; bottom: number; size: number; wait: number; spare?: boolean; second?: boolean }

/** The light of a lamp: the halo round its flame and the pool of light on the ground. Lies behind the children. */
function LampLight({ x, bottom, size, wait, spare, second }: LampProps) {
    const at = { left: `${x}cqw`, fontSize: `${size}cqh`, "--wait": `${wait}s` } as CSSProperties;
    return (
        <div className={second ? "fs-diwali-second" : spare ? "fs-diwali-spare" : undefined}>
            <div className="fs-diwali-pool" style={{ ...at, bottom: `${bottom + 1}cqh` }} />
            <div className="fs-diwali-halo" style={{ ...at, bottom: `${bottom + size * 0.72}cqh` }}>
                <div className="fs-diwali-breath" style={{ animationDelay: `${-wait * 2.3}s` }} />
            </div>
        </div>
    );
}

/** A clay lamp with a painted rim and a flame that is lit after `wait` seconds. */
function Lamp({ x, bottom, size, wait, spare, second }: LampProps) {
    return (
        <svg className={`fest-actor${second ? " fs-diwali-second" : spare ? " fs-diwali-spare" : ""}`} viewBox="0 0 48 44" style={{ overflow: "visible", height: `${size}cqh`, left: `${x}cqw`, bottom: `${bottom}cqh`, marginLeft: `${(-size * 24) / 44}cqh` }} aria-hidden="true">
            <ellipse cx="24" cy="42.500" rx="15" ry="2" fill="#000" opacity=".3" />
            <path d="M2 24c1 11 9 17 14 18h16c5-1 13-7 14-18z" fill="#c2410c" />
            <path d="M30 42h2c5-1 13-7 14-18h-6c0 9-4 15-10 18z" fill="#9a3412" />
            <ellipse cx="24" cy="24" rx="22" ry="5" fill="#ea580c" />
            <ellipse cx="24" cy="24" rx="17" ry="3.200" fill="#fbbf24" />
            <path d="M7 31q17 9 34 0" fill="none" stroke="#fde68a" strokeWidth="2" strokeDasharray="0.100 4.200" strokeLinecap="round" />
            <path d="M24 25v-3" stroke="#fff7ed" strokeWidth="2.500" strokeLinecap="round" />
            <g transform="translate(24 22) scale(1.150)">
                <g className="fs-diwali-flame" style={{ "--wait": `${wait}s` } as CSSProperties}>
                    <Flame />
                </g>
            </g>
        </svg>
    );
}

const SPARKS = [[21, 5], [16, 17], [4, 23], [-11, 19], [-21, 9], [-19, -7], [-10, -18], [5, -20], [17, -13], [24, -5], [-16, 23], [12, 24]];

/** A burning sparkler held in the hand at (0, 0), pointing along the arm. */
function Sparkler() {
    return (
        <>
            <path d="M0-4v19" stroke="#cbd5e1" strokeWidth="1.500" strokeLinecap="round" />
            <g transform="translate(0 17)">
                {[23, 20, 17, 14, 11, 8, 5].map((r) => <circle key={r} r={r} fill="#fde68a" opacity={0.7 / r} />)}
                {["#fff7ed", "#fde047", "#fdba74"].map((colour, set) => (
                    <g key={set} className="fs-diwali-rays" style={{ animationDelay: `${-set * 0.15}s` }}>
                        <path d="M0-4v-9M0 4v7M4 0h8M-4 0h-7M3-3l5-5M-3 3l-6 6M3 3l5 4M-3-3l-4-5" stroke={colour} strokeWidth="1.300" strokeLinecap="round" transform={`rotate(${set * 15})`} />
                    </g>
                ))}
                {SPARKS.map(([dx, dy], i) => (
                    <circle key={i} className="fs-diwali-spark" r="1.600" fill={i % 3 ? "#fde047" : "#fff"} style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, animationDelay: `${-((i * 0.37) % 0.9)}s` } as CSSProperties} />
                ))}
                <circle r="2.800" fill="#fff" />
            </g>
        </>
    );
}

/** Marigolds tucked into the hair. */
const Marigolds = () => (
    <>
        {[[41, 9], [45, 13.5], [47, 18.5]].map(([x, y]) => (
            <g key={x}>
                <circle cx={x} cy={y} r="3" fill="#f97316" stroke="#fdba74" strokeWidth="1.200" strokeDasharray="1.200 1" />
                <circle cx={x} cy={y} r="1" fill="#fef08a" />
            </g>
        ))}
    </>
);

/** A brass plate with a lit lamp on it, held in front of the body. `turn` undoes the slant of the arm. */
function LampOnPlate({ turn }: { turn: number }) {
    return (
        <g transform={`rotate(${turn})`}>
            {[17, 15, 13, 11, 9, 7].map((r) => <circle key={r} cy="-19" r={r} fill="#fde68a" opacity={0.8 / r} />)}
            <ellipse cy="-1.500" rx="12" ry="3" fill="#ca8a04" />
            <ellipse cy="-2.500" rx="12" ry="3" fill="#facc15" />
            <path d="M-7.500-9c.5 4 3 7 5 7h5c2 0 4.500-3 5-7z" fill="#c2410c" />
            <ellipse cy="-9" rx="7.500" ry="1.900" fill="#ea580c" />
            <g transform="translate(0 -9) scale(.8)">
                <Flame />
            </g>
        </g>
    );
}

/** A rangoli of coloured powder lying on the ground, seen at a slant. */
function GroundRangoli({ x, bottom, width }: { x: number; bottom: number; width: number }) {
    const petals = (count: number, distance: number, rx: number, ry: number, colours: string[]) =>
        Array.from({ length: count }, (_, i) => (
            <ellipse key={`${distance}-${i}`} cy={-distance} rx={rx} ry={ry} fill={colours[i % colours.length]} transform={`rotate(${(i * 360) / count})`} />
        ));
    return (
        <svg className="fest-actor fs-diwali-spare" viewBox="-64 -22 128 44" style={{ width: `${width}cqh`, left: `${x}cqw`, bottom: `${bottom}cqh`, marginLeft: `${-width / 2}cqh` }} aria-hidden="true">
            <g transform="scale(1 .34)">
                {petals(16, 58, 2.6, 2.6, ["#fff"])}
                {petals(16, 45, 8.5, 10, ["#f472b6", "#fbbf24"])}
                <circle r="42" fill="#7e22ce" />
                <circle r="42" fill="none" stroke="#fff" strokeWidth="1.600" />
                {petals(12, 29, 6.5, 11, ["#22d3ee", "#fff7ed"])}
                <circle r="21" fill="#db2777" />
                {petals(8, 12, 5, 9, ["#fde047", "#fb923c"])}
                <circle r="5" fill="#fff" />
            </g>
        </svg>
    );
}

/** A flowerpot cracker: a small clay cone with a fountain of sparks. */
function Fountain({ x }: { x: number }) {
    return (
        <>
            <div className="fs-diwali-glow" style={{ left: `${x}cqw`, bottom: "42cqh" }} />
            <svg className="fest-actor" viewBox="-30 -84 60 86" style={{ height: "86cqh", left: `${x}cqw`, bottom: "8cqh", marginLeft: "-30cqh", overflow: "visible" }} aria-hidden="true">
                <ellipse rx="11" ry="2" fill="#000" opacity=".25" />
                {Array.from({ length: 30 }, (_, i) => {
                    const dx = ((i * 11) % 30) * 1.5 - 21.75;
                    return (
                        <g key={i} className="fs-diwali-drop" style={{ "--dx": `${dx}px`, "--up": `${-56 + Math.abs(dx) * 0.9 + (i % 4) * 5}px`, animationDelay: `${-i * 0.0433}s` } as CSSProperties}>
                            <path d="M0-18.500v6" stroke={["#fde047", "#fff7ed", "#fdba74"][i % 3]} strokeWidth={i % 2 ? 0.9 : 1.4} strokeLinecap="round" transform={`rotate(${dx * 1.2} 0 -15)`} />
                        </g>
                    );
                })}
                <path d="M-1.500-14Q-6-36 0-50 6-36 1.500-14z" fill="#fef3c7" opacity=".4" className="fest-flame" />
                <path d="M-2-15h4L8 0H-8z" fill="#be185d" />
                <path d="M-4.500-9h9l1.500 4H-6z" fill="#fde047" />
            </svg>
        </>
    );
}

const CARD_LAMPS = [4, 13, 26, 35, 65, 74, 87, 96];
const WIDE_LAMPS = [2, 7.5, 15, 30, 35.5, 44, 52.5, 61, 68.5, 76, 83.5, 91, 98];

/** Diwali: a row of clay lamps is lit one by one, while children play with sparklers and carry a lamp. */
export function DiwaliScene({ wide }: { wide?: boolean }) {
    const lamps: LampProps[] = (wide ? WIDE_LAMPS : CARD_LAMPS).map((x, i) => ({
        x, bottom: i % 2 ? 6 : 2, size: 27, wait: 0.5 + i * (wide ? 0.4 : 0.5), second: wide && i % 2 === 1,
    }));
    const centre: LampProps = { x: wide ? 22.5 : 50, bottom: 17, size: 36, wait: 0, spare: wide };

    return (
        <div className={wide ? "fs-diwali-wide" : "fs-diwali-card"}>
            {wide && <div className="fs-diwali-dusk" />}
            {[...lamps, centre].map((lamp, i) => <LampLight key={i} {...lamp} />)}
            <GroundRangoli x={centre.x} bottom={1} width={124} />
            <Person
                height="76cqh" className="fest-actor fs-diwali-girl fs-diwali-dance" style={{ left: "calc(var(--x) - 23.400cqh)", bottom: "13cqh" }}
                outfit="frock" hair="plaits" top="#facc15" bottom="#db2777" trim="#db2777" mouth="open" bindi legs="dance" beat={0.7}
                leftArm={[112, 138]} rightArm={[30, 62]} leftHand={<Sparkler />} headwear={<Marigolds />}
            />
            <div className="fs-diwali-glow fs-diwali-boy" style={{ left: "var(--x)", bottom: "57cqh" }} />
            <Person
                height="79cqh" className="fest-actor fs-diwali-boy fs-diwali-dance" style={{ left: "calc(var(--x) - 24.300cqh)", bottom: "13cqh" }}
                outfit="kurta" top="#0d9488" bottom="#fff7ed" trim="#fde047" legs="dance" beat={1.5} offset={0.8}
                leftArm={[-23, -26]} rightArm={[-23, -26]} rightHand={<LampOnPlate turn={-24.5} />}
            />
            {wide && (
                <div className="fs-diwali-spare">
                    <Fountain x={48.2} />
                    <Person
                        height="74cqh" className="fest-actor fs-diwali-dance" style={{ left: "calc(56.700cqw - 22.800cqh)", bottom: "13cqh" }}
                        outfit="frock" hair="bob" top="#22d3ee" bottom="#facc15" trim="#facc15" mouth="open" legs="dance" beat={0.55} offset={0.3}
                        leftArm={[40, 80]} rightArm={[112, 138]} rightHand={<Sparkler />}
                    />
                </div>
            )}
            <Lamp {...centre} />
            {lamps.map((lamp, i) => <Lamp key={i} {...lamp} />)}
        </div>
    );
}
