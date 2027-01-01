import type { CSSProperties } from "react";
import { Person, type PersonProps } from "./Person";
import "./IndependenceDayScene.css";

const SAFFRON = "#ff8a1f";
const WHITE = "#ffffff";
const GREEN = "#1f9d4d";
const NAVY = "#1e2a6b";

const vars = (values: Record<string, string>) => values as CSSProperties;

/** A paper kite tied at the origin, with its nose up and a ribbon tail that hangs down. */
const PaperKite = ({ color, lean }: { color: string; lean: number }) => (
    <g transform={`rotate(${lean})`}>
        <g transform={`translate(0 20) rotate(${-lean})`}>
            <g className="fs-ind-tail">
                <path d="M0 0q6 5 0 10t0 10 0 10" stroke={NAVY} strokeWidth="1.200" strokeLinecap="round" />
                <path d="M0 10l-5-2.500v5zM0 10l5-2.500v5zM0 20l-5-2.500v5zM0 20l5-2.500v5zM0 30l-5-2.500v5zM0 30l5-2.500v5z" fill={color} stroke={NAVY} strokeWidth=".8" strokeLinejoin="round" />
            </g>
        </g>
        <path d="M0 14l-6.500 8.500q6.500 2.500 13 0z" fill={color} stroke={NAVY} strokeWidth="1.400" strokeLinejoin="round" />
        <path d="M0-18L18 0 0 17-18 0z" fill={color} />
        <path d="M0-18L18 0 0 17z" fill={NAVY} opacity=".1" />
        <path d="M0-9L8.500 0 0 8-8.500 0z" fill={color === WHITE ? SAFFRON : WHITE} opacity=".92" />
        <path d="M0-18L18 0 0 17-18 0zM0-18v35M-18 0Q0-15 18 0" stroke={NAVY} strokeWidth="1.400" strokeLinejoin="round" />
    </g>
);

/** The string from the hand (0, 0) to a kite `dx` across and `dy` up. `turn` undoes the angle of the arm. */
function KiteLine({ dx, dy, turn, color, delay }: { dx: number; dy: number; turn: number; color: string; delay: number }) {
    const string = `M0 0Q${dx * 0.55} ${-dy * 0.3} ${dx} ${-dy}`;
    return (
        <g transform={`rotate(${turn})`}>
            <g className="fs-ind-sway" style={{ animationDelay: `${delay}s` }}>
                <path d={string} stroke="#fff" strokeOpacity=".7" strokeWidth="2.800" />
                <path d={string} stroke={NAVY} strokeWidth="1.100" />
                <g transform={`translate(${dx} ${-dy})`}>
                    <g className="fs-ind-tip" style={{ animationDelay: `${delay * 1.3}s` }}>
                        <PaperKite color={color} lean={dx > 0 ? 20 : -20} />
                    </g>
                </g>
            </g>
        </g>
    );
}

/** The reel of string, held by the end of its handle in front of the tummy. */
const Reel = ({ toLeft }: { toLeft?: boolean }) => (
    <g transform={`scale(${toLeft ? -1 : 1} 1) rotate(-14)`}>
        <path d="M-5 0h32" stroke="#7c4a1e" strokeWidth="3" strokeLinecap="round" />
        <rect x="8" y="-5" width="12" height="10" fill="#fffbeb" />
        <path d="M10.500-5v10M13-5v10M15.500-5v10M18-5v10" stroke={NAVY} strokeOpacity=".4" strokeWidth=".9" />
        <path d="M7.500-7.500v15M20.500-7.500v15" stroke="#facc15" strokeWidth="3.600" strokeLinecap="round" />
    </g>
);

type FlyerProps = { left?: string; right?: string; className?: string; kite: string; toLeft?: boolean; delay: number } & Pick<PersonProps, "outfit" | "top" | "bottom" | "trim" | "skin" | "hair" | "legs" | "beat" | "mouth">;

/** A child flying a kite: one hand on the string, the reel in the other. */
function Flyer({ left, right, className = "", kite, toLeft, delay, ...look }: FlyerProps) {
    const string = <KiteLine dx={toLeft ? -66 : 66} dy={27} turn={toLeft ? -112 : 112} color={kite} delay={delay} />;
    const reel = <Reel toLeft={toLeft} />;
    const flying: [number, number] = [107, 117];
    const holding: [number, number] = [-10, -4];
    return (
        <Person
            beat={1.3}
            {...look}
            className={`fest-actor ${className}`}
            style={{ left, right }}
            height="79cqh"
            offset={-delay}
            leftArm={toLeft ? flying : holding}
            rightArm={toLeft ? holding : flying}
            leftHand={toLeft ? string : reel}
            rightHand={toLeft ? reel : string}
        />
    );
}

/** A paper pinwheel on a stick, held upright; `turn` undoes the angle of the arm. */
const Pinwheel = ({ turn }: { turn: number }) => (
    <g transform={`rotate(${turn})`}>
        <path d="M0 6V-20" stroke="#7c4a1e" strokeWidth="1.800" strokeLinecap="round" />
        <g transform="translate(0 -20)">
            <g className="fs-ind-spin">
                {[0, 90, 180, 270].map((angle) => (
                    <path key={angle} transform={`rotate(${angle})`} d="M0 0C-1-7 3-12 10-11 9-7 6-2 0 0z" fill={angle % 180 ? GREEN : SAFFRON} stroke={NAVY} strokeWidth=".9" strokeLinejoin="round" />
                ))}
            </g>
            <circle r="1.800" fill="#facc15" stroke={NAVY} strokeWidth=".8" />
        </g>
    </g>
);

/** A child who hops and cheers with a pinwheel. */
const Cheerer = ({ left, className = "" }: { left: string; className?: string }) => (
    <div className={`fest-actor ${className}`} style={{ left }}>
        <div style={{ position: "absolute", left: "10cqh", bottom: "0.5cqh", width: "23cqh", height: "4cqh", borderRadius: "50%", background: "rgba(0,0,0,.2)" }} />
        <div className="fs-ind-hop">
            <Person
                height="70cqh"
                outfit="shirt"
                top="#2563eb"
                bottom={NAVY}
                trim="#facc15"
                skin="#d69a6a"
                mouth="open"
                beat={0.5}
                leftArm={[132, 158]}
                rightArm={[140, 152]}
                rightHand={<Pinwheel turn={146} />}
            />
        </div>
    </div>
);

/** A white dove flapping to the right with a sprig in its beak. */
const Dove = ({ bottom, seconds, delay, rest, size = 19 }: { bottom: number; seconds: number; delay: number; rest: string; size?: number }) => (
    <div className="fest-actor fest-cross" style={{ ...vars({ "--from": "-30cqh", "--to": "calc(100cqw + 6cqh)", "--rest": rest }), left: 0, bottom: `${bottom}cqh`, animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}>
        <svg className="fs-ind-glide" viewBox="0 0 48 40" style={{ display: "block", height: `${size}cqh`, overflow: "visible", animationDelay: `${delay}s` }} fill="#fff" stroke="#475569" strokeWidth="1.400" strokeLinejoin="round" aria-hidden="true">
            <path className="fs-ind-flap" d="M21 21C20 12 23 4 30-2c2 7 4 14 1 21z" fill="#e2e8f0" />
            <path d="M10 23L-2 17l1.500 5.500L-3 27l12 .5z" />
            <path d="M6 23c6-3 11-4 16-4 5 0 7-6 13-6 4 0 6.500 2.500 6.500 5.500C41.500 26 34 31 25 31 17 31 12 27 6 25z" />
            <path className="fs-ind-flap" d="M17 22C11 14 10 5 14-5c7 5 13 13 15 25-3 4-9 5-12 2z" />
            <path d="M41 17l6 2-6 1.600z" fill="#fb923c" stroke="none" />
            <circle cx="36.500" cy="17.500" r="1.500" fill={NAVY} stroke="none" />
            <path d="M46 19q3 4 2 8M47.500 21.500q4-1 4.500 2-3.500 1-4.500-2zM48 24.500q-4 0-4 3 3.500 0 4-3z" stroke={GREEN} fill={GREEN} strokeWidth="1" />
        </svg>
    </div>
);

const Cloud = ({ left, bottom, width, delay }: { left: string; bottom: number; width: number; delay: number }) => (
    <svg viewBox="0 0 60 24" className="fest-actor fs-ind-drift" style={{ left, bottom: `${bottom}cqh`, width: `${width}cqh`, animationDelay: `${delay}s` }} aria-hidden="true">
        <path d="M8 22a7 7 0 0 1 1-14 11 11 0 0 1 20-3 9 9 0 0 1 16 4 6.500 6.500 0 0 1 5 13z" fill="#bfdbfe" opacity=".6" />
    </svg>
);

/** The grass the children stand on, with a few flowers. */
const Meadow = ({ flowers }: { flowers: number }) => (
    <>
        <div className="fest-actor" style={{ left: "-6cqw", width: "64cqw", height: "10cqh", borderRadius: "50% 50% 0 0 / 100% 100% 0 0", background: "#86c98b" }} />
        <div className="fest-actor" style={{ left: "42cqw", width: "66cqw", height: "11cqh", borderRadius: "50% 50% 0 0 / 100% 100% 0 0", background: "#74bd7b" }} />
        {Array.from({ length: flowers }, (_, i) => (
            <svg key={i} viewBox="0 0 16 16" className="fest-actor" style={{ left: `${((i + 0.45) / flowers) * 100}cqw`, bottom: `${1 + (i % 3)}cqh`, height: "9cqh", overflow: "visible" }} aria-hidden="true">
                <path d="M3 16q0-5-2.500-8M4.500 16V6M6 16q0-5 3-8M12 16v-6" stroke="#2f8a43" strokeWidth="1.300" strokeLinecap="round" fill="none" />
                <circle cx="12" cy="8.500" r="3" fill={i % 2 ? "#fff" : SAFFRON} />
                <circle cx="12" cy="8.500" r="1.200" fill="#facc15" />
            </svg>
        ))}
    </>
);

/** A child who runs back and forth under the sign-in form with a kite behind. */
const Runner = () => (
    <div className="fest-actor fest-patrol fs-ind-far" style={{ ...vars({ "--from": "max(492cqh, 64cqw)", "--to": "calc(100cqw - 114cqh)", "--rest": "76cqw" }), height: "100%", width: "49cqh", animationDuration: "14s", animationDelay: "-2s" }}>
        <Flyer left="0" kite={SAFFRON} toLeft delay={-0.7} outfit="kurta" top="#0e7490" bottom="#fef3c7" trim="#facc15" skin="#a9683f" legs="walk" beat={0.42} mouth="open" />
    </div>
);

/** Independence Day: children flying saffron, white and green kites, with a dove passing by. */
export function IndependenceDayScene({ wide }: { wide?: boolean }) {
    return (
        <>
            <Cloud left="20cqw" bottom={70} width={62} delay={-3} />
            <Cloud left="74cqw" bottom={64} width={54} delay={-9} />
            {wide && <Cloud left="53cqw" bottom={68} width={66} delay={-6} />}
            <Dove bottom={78} seconds={wide ? 21 : 13} delay={-6} rest={wide ? "62cqw" : "82.5cqw"} />
            {wide && <div className="fs-ind-mid"><Dove bottom={74} seconds={21} delay={-7.200} rest="67cqw" size={16} /></div>}
            <Meadow flowers={wide ? 13 : 7} />
            {wide && <Runner />}
            <Flyer left={wide ? "2cqw" : "1cqw"} kite={SAFFRON} delay={-0.4} outfit="kurta" top="#f97316" bottom={NAVY} trim="#fff7ed" skin="#b97a4b" />
            <Flyer left={wide ? "max(min(126cqh, 100cqw - 118cqh), 18.500cqw)" : "28.500cqw"} kite={WHITE} delay={-1.900} outfit="frock" top="#16a34a" bottom="#facc15" trim="#fff7ed" skin="#d69a6a" hair="plaits" mouth="open" />
            <Cheerer left={wide ? "max(252cqh, 33cqw)" : "57cqw"} className={wide ? "fs-ind-mid" : ""} />
            <Flyer
                left={wide ? "max(377cqh, 49cqw)" : undefined}
                right={wide ? undefined : "1cqw"}
                className={wide ? "fs-ind-mid" : ""}
                kite={GREEN}
                toLeft
                delay={-1.100}
                outfit="kurta"
                top="#be185d"
                bottom="#fbcfe8"
                trim="#facc15"
                skin="#c98a5b"
                hair="bob"
            />
        </>
    );
}
