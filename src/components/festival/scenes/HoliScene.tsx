import type { CSSProperties } from "react";
import { Person } from "./Person";
import "./HoliScene.css";

const PINK = "#ec4899";
const YELLOW = "#fde047";
const GREEN = "#4ade80";
const CYAN = "#22d3ee";
const ORANGE = "#fb923c";
const VIOLET = "#a855f7";
const WHITE = "#fffdf7";
const CREAM = "#f1e8d6";

const vars = (values: Record<string, string>) => values as CSSProperties;
const powder = (color: string) => `radial-gradient(circle, ${color} 0%, ${color} 8%, transparent 68%)`;

/** A splash of wet colour, `r` units across its middle. */
function Splash({ x, y, r, color, turn = 0 }: { x: number; y: number; r: number; color: string; turn?: number }) {
    return (
        <path
            transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 10})`}
            fill={color}
            d="M-2-8.500C3-11 8-8 7.500-3 13-2 11.500 5 7 5.500 5 11-2 11.500-3.500 7-9 9.500-12.500 3-8.500 0-11-5-6.500-9.500-2-8.500zM10 8.500a2.300 2.300 0 1 0 4.600 0 2.300 2.300 0 1 0-4.600 0zM8-10a1.700 1.700 0 1 0 3.400 0A1.700 1.700 0 1 0 8-10zM-14-4.500a1.500 1.500 0 1 0 3 0 1.500 1.500 0 1 0-3 0z"
        />
    );
}

/** Colour rubbed on the cheeks and forehead, and dusted over the hair. */
function FacePaint({ left, right, hair }: { left: string; right: string; hair: string }) {
    return (
        <g>
            <path d="M23 9.500c2-4.500 7-5.500 11-5 5 .5 8 2.500 9.500 6-1.500 1.800-3-.6-4.800 .4-1.700 1-2.900-1.300-4.700-.6-2.200 .9-2.800 2.400-5 1.700-1.700-.6-1.600-2-3-2s-2.300 .6-3-.5z" fill={hair} />
            <path d="M19.300 25.500c2-1.700 5.700-1 6.200 1.300 1.500 1.700 .2 4.500-2 4.300-1.500 1.500-3.700 .4-3.500-1.200-1.600-1-1.900-3.200-.7-4.400z" fill={left} />
            <path d="M44.500 26c-1.600-1.900-5.200-1.700-6 .5-1.700 1.400-.9 4.400 1.300 4.500 1.300 1.700 3.600 .9 3.700-.8 1.800-.8 2.300-2.900 1-4.200z" fill={right} />
            <path d="M29.500 14.500q3-1.300 5.500 .3" stroke={left} strokeWidth="2.600" strokeLinecap="round" />
        </g>
    );
}

const JET = Array.from({ length: 20 }, (_, i) => {
    const u = (i + 0.5) / 20;
    return { x: 54 * u, y: -14.5 * u + 19.8 * u * u, r: (Math.atan((-14.5 + 39.6 * u) / 54) * 180) / Math.PI, s: 0.6 + 0.6 * u };
});
const SPRAY: [number, number][] = [[-11, -16], [-17, -6], [-2, -20], [10, -17], [-15, 7], [16, -7], [3, 14]];

/** The water gun with its jet, held at the origin and pointing along +x. The drops land 54 units past the nozzle. */
function Pichkari() {
    return (
        <g transform="rotate(55)">
            {/* the jet, in upright axes with the nozzle at the origin */}
            <g transform="translate(29 -7.800)">
                {JET.map(({ x, y, r, s }, i) => (
                    <ellipse
                        key={i}
                        className="fs-holi-drop"
                        rx="5"
                        ry="2.700"
                        fill={i % 3 === 1 ? "#67e8f9" : CYAN}
                        style={{ ...vars({ "--x": `${x}px`, "--y": `${y}px`, "--r": `${r}deg`, "--s": `${s}` }), animationDelay: `${i * 0.045 - 2.4}s` }}
                    />
                ))}
                <g transform="translate(54 5.300)">
                    <g className="fs-holi-gate">
                        <circle r="8" fill={CYAN} opacity=".5" />
                        <circle r="4.400" fill="#cffafe" />
                        {SPRAY.map(([dx, dy], i) => (
                            <circle
                                key={i}
                                className="fs-holi-spray"
                                r={i % 2 ? 2 : 2.8}
                                fill={i % 3 ? CYAN : "#cffafe"}
                                style={{ ...vars({ "--dx": `${dx}px`, "--dy": `${dy}px` }), animationDelay: `${-i * 0.057}s` }}
                            />
                        ))}
                    </g>
                </g>
            </g>
            <g transform="rotate(-15)">
                <path d="M19-3.200L29.500-1.400v2.800L19 3.200z" fill="#dc2626" />
                <rect x="-11" y="-4.600" width="31" height="9.200" rx="2" fill="#facc15" />
                <path d="M-8-2.400h25" stroke="#fef9c3" strokeWidth="1.600" strokeLinecap="round" />
                <path d="M-9-4.600v9.200M17-4.600v9.200" stroke="#16a34a" strokeWidth="3" />
            </g>
        </g>
    );
}

/** The rod that the other hand pushes into the water gun. */
const Plunger = () => (
    <g transform="rotate(-62)">
        <path d="M0 0h15" stroke="#e5e7eb" strokeWidth="2.600" />
        <path d="M-1-5v10" stroke="#dc2626" strokeWidth="3.600" strokeLinecap="round" />
    </g>
);

/** A brass plate of gulal carried on the palm; `turn` undoes the angle of the arm so that it stays level. */
const Plate = ({ color, turn }: { color: string; turn: number }) => (
    <g transform={`rotate(${turn}) translate(0 -3)`}>
        <path d="M-11-1.500C-8-10-3-12 0-12s8 2 11 10.500z" fill={color} />
        <circle cx="-3" cy="-7" r="1.200" fill="#fff" opacity=".6" />
        <path d="M-15-2.500h30q-3 6-15 6t-15-6z" fill="#d97706" />
        <ellipse cy="-2.500" rx="15" ry="2.200" fill="#fbbf24" />
        <path d="M-11-2.500C-8-9-3-11 0-11s8 2 11 8.500z" fill={color} />
    </g>
);

/** Three heaps of powder on a brass plate on the ground. */
const Thali = ({ left, width, colors }: { left: string; width: number; colors: [string, string, string] }) => (
    <svg viewBox="0 0 60 26" className="fest-actor" style={{ left, bottom: "1cqh", width: `${width}cqh`, overflow: "visible" }} aria-hidden="true">
        <path d="M0 17q3 9 30 9t30-9z" fill="#b45309" />
        <ellipse cx="30" cy="17" rx="30" ry="5" fill="#fbbf24" />
        <path d="M19 17C22 4 26 0 30 0s8 4 11 17z" fill={colors[1]} />
        <path d="M4 18C7 8 11 5 15 5s8 3 11 13q-11 3-22 0z" fill={colors[0]} />
        <path d="M34 18C37 8 41 5 45 5s8 3 11 13q-11 3-22 0z" fill={colors[2]} />
        <path d="M27 6q1-3 3-3.500M12 11q1-2.500 3-3M42 11q1-2.500 3-3" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="1.600" strokeLinecap="round" />
    </svg>
);

/** A water balloon held by its knot. */
const Balloon = ({ color }: { color: string }) => (
    <g>
        <path d="M0 21c-8 0-9.500-6-8-11C-7 6-4 3 0 3s7 3 8 7c1.500 5 0 11-8 11z" fill={color} />
        <path d="M0 4l-2.500-4h5z" fill={color} />
        <path d="M-4.500 14q-.5 3 2 4" stroke="#fff" strokeOpacity=".85" strokeWidth="1.800" strokeLinecap="round" />
    </g>
);

/** A bucket of coloured water with balloons in it and beside it. */
const Bucket = ({ left }: { left: string }) => (
    <svg viewBox="0 0 56 48" className="fest-actor" style={{ left, bottom: "1cqh", height: "42cqh", overflow: "visible" }} aria-hidden="true">
        {[[17, 13, YELLOW], [28, 10, GREEN], [37, 14, ORANGE]].map(([x, y, color], i) => (
            <g key={i} transform={`translate(${x} ${y}) rotate(${(i - 1) * 24})`}>
                <circle r="7" fill={String(color)} />
                <path d="M0-7l-2.200-3h4.400z" fill={String(color)} />
                <path d="M-3.500-2.500q1-2 3-2.300" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.500" strokeLinecap="round" />
            </g>
        ))}
        <path d="M8 17l4 29q15 4 30 0l4-29z" fill="#2563eb" />
        <path d="M8 17q19 7 38 0l-.7 5q-18.300 6-36.600 0z" fill={PINK} />
        <path d="M8 17q19 7 38 0" fill="none" stroke="#93c5fd" strokeWidth="2.600" strokeLinecap="round" />
        <path d="M8 18C2 34 18 40 26 40" fill="none" stroke="#dbeafe" strokeWidth="1.600" />
        <g className="fs-holi-wobble">
            <path d="M52 45c-7 0-8-5-7-9 1-3 4-5 7-5s6 2 7 5c1 4 0 9-7 9z" fill={PINK} />
            <path d="M52 31l-2-3h4z" fill={PINK} />
            <path d="M48 37q1-2.500 3-3" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.500" strokeLinecap="round" />
        </g>
    </svg>
);

/** Colour spilt on the ground. */
const Spill = ({ left, width, color }: { left: string; width: number; color: string }) => (
    <div className="fest-actor" style={{ left, bottom: "-3cqh", width: `${width}cqh`, height: "12cqh", borderRadius: "50%", opacity: 0.75, background: `radial-gradient(closest-side, ${color} 45%, transparent)` }} />
);

const CLOUDS: [number, number, number][] = [[-16, 8, 44], [-32, 2, 46], [-26, 15, 36], [-46, 10, 40], [-34, -10, 36]];
const GRAINS: [number, number][] = [[-38, -22], [-52, -8], [-26, -30], [-46, 6], [-14, -32], [-58, -20]];

/** One handful of gulal leaving the hand at (left, bottom) and bursting to the left. */
function Handful({ left, bottom, colors, delay, late }: { left: number; bottom: number; colors: [string, string]; delay: number; late?: boolean }) {
    const className = late ? " fs-holi-late" : "";
    return (
        <>
            {CLOUDS.map(([dx, dy, size], i) => (
                <div
                    key={i}
                    className={`fs-holi-cloud${className}`}
                    style={{
                        ...vars({ "--dx": `${dx}cqh`, "--dy": `${-dy}cqh` }),
                        left: `${left - size / 2}cqh`, bottom: `${bottom - size / 2}cqh`, width: `${size}cqh`, height: `${size}cqh`,
                        background: powder(colors[i % 2]), animationDelay: `${delay + i * 0.03}s`,
                    }}
                />
            ))}
            {GRAINS.map(([dx, dy], i) => (
                <div
                    key={i}
                    className={`fs-holi-grain${className}`}
                    style={{
                        ...vars({ "--dx": `${dx}cqh`, "--dy": `${dy}cqh` }),
                        left: `${left}cqh`, bottom: `${bottom}cqh`, width: `${i % 2 ? 2 : 2.8}cqh`, height: `${i % 2 ? 2 : 2.8}cqh`,
                        background: colors[i % 2], animationDelay: `${delay + i * 0.02}s`,
                    }}
                />
            ))}
        </>
    );
}

/** A boy squirting coloured water at a laughing girl. */
function WaterFight({ left }: { left: string }) {
    return (
        <div className="fest-actor" style={{ left, height: "100%" }}>
            <Spill left="92cqh" width={62} color={CYAN} />
            <Spill left="-4cqh" width={56} color={YELLOW} />
            <Person
                className="fest-actor fs-holi-dance"
                style={{ left: "95cqh" }}
                height="82cqh"
                outfit="frock"
                top={WHITE}
                bottom={PINK}
                trim={ORANGE}
                skin="#d69a6a"
                hair="plaits"
                mouth="open"
                legs="dance"
                beat={0.6}
                leftArm={[98, 122]}
                rightArm={[120, 150]}
                front={
                    <>
                        <Splash x={26} y={51} r={6} color={CYAN} />
                        <Splash x={38} y={68} r={6} color={PINK} turn={40} />
                        <Splash x={23} y={71} r={4.5} color={YELLOW} turn={90} />
                        <Splash x={39} y={46} r={3.5} color={GREEN} turn={150} />
                    </>
                }
                headwear={<FacePaint left={CYAN} right={YELLOW} hair={PINK} />}
            />
            <Person
                className="fest-actor"
                style={{ left: 0 }}
                height="88cqh"
                outfit="kurta"
                top={WHITE}
                bottom={CREAM}
                trim="#e7d9bd"
                skin="#b97a4b"
                beat={1.2}
                leftArm={[-60, -45]}
                rightArm={[55, 56]}
                leftHand={<Plunger />}
                rightHand={<Pichkari />}
                front={
                    <>
                        <Splash x={27} y={47} r={4.5} color={VIOLET} turn={20} />
                        <Splash x={37} y={66} r={6} color={GREEN} turn={70} />
                        <Splash x={25} y={64} r={5} color={ORANGE} turn={120} />
                    </>
                }
                headwear={<FacePaint left={GREEN} right={PINK} hair={YELLOW} />}
            />
        </div>
    );
}

/** A boy throwing handfuls of gulal over a dancing girl. */
function PowderFight({ left, right, className = "" }: { left?: string; right?: string; className?: string }) {
    return (
        <div className={`fest-actor ${className}`} style={{ left, right, height: "100%", width: "150cqh" }}>
            <Spill left="0cqh" width={62} color={YELLOW} />
            <Spill left="84cqh" width={62} color={PINK} />
            <Person
                className="fest-actor fs-holi-dance"
                style={{ left: "4cqh" }}
                height="82cqh"
                outfit="kurta"
                top={WHITE}
                bottom={CREAM}
                trim="#e7d9bd"
                skin="#c98a5b"
                hair="bob"
                mouth="open"
                legs="dance"
                beat={0.5}
                offset={0.2}
                leftArm={[126, 148]}
                rightArm={[132, 154]}
                front={
                    <>
                        <Splash x={27} y={62} r={6.500} color={YELLOW} turn={15} />
                        <Splash x={38} y={50} r={5.500} color={PINK} turn={60} />
                        <Splash x={39} y={69} r={4} color={CYAN} turn={100} />
                        <Splash x={26} y={46} r={3.500} color={GREEN} turn={140} />
                    </>
                }
                headwear={<FacePaint left={YELLOW} right={PINK} hair={GREEN} />}
            />
            <Person
                className="fest-actor"
                style={{ left: "86cqh" }}
                height="86cqh"
                outfit="shirt"
                top={WHITE}
                bottom="#e0e7ff"
                trim="#e5e7eb"
                skin="#a9683f"
                beat={0.9}
                leftArm={[30, 142]}
                rightArm={[58, 64]}
                rightHand={<Plate color={PINK} turn={61} />}
                front={
                    <>
                        <Splash x={28} y={50} r={6} color={ORANGE} turn={30} />
                        <Splash x={38} y={59} r={5} color={GREEN} turn={80} />
                        <Splash x={26} y={62} r={3.500} color={VIOLET} turn={130} />
                    </>
                }
                headwear={<FacePaint left={ORANGE} right={GREEN} hair={VIOLET} />}
            />
            <Thali left="55cqh" width={36} colors={[CYAN, YELLOW, GREEN]} />
            {/* the arm is at its highest at 0 s, 1.8 s, 3.6 s...; the powder leaves just before that */}
            <Handful left={93} bottom={62} colors={[YELLOW, ORANGE]} delay={-3.75} />
            <Handful left={93} bottom={62} colors={[GREEN, "#f9a8d4"]} delay={-1.95} late />
        </div>
    );
}

/** A child behind the bucket, swinging a water balloon overhead. */
function BalloonChild({ left }: { left: string }) {
    return (
        <div className="fest-actor" style={{ left, height: "100%", width: "50cqh" }}>
            <Person
                className="fest-actor"
                style={{ left: 0 }}
                height="78cqh"
                outfit="shirt"
                top={WHITE}
                bottom="#e0e7ff"
                trim="#e5e7eb"
                skin="#d69a6a"
                beat={0.7}
                offset={0.3}
                leftArm={[128, 158]}
                rightArm={[60, 38]}
                leftHand={<Balloon color={CYAN} />}
                front={
                    <>
                        <Splash x={27} y={47} r={6} color={PINK} />
                        <Splash x={38} y={54} r={5} color={YELLOW} turn={70} />
                    </>
                }
                headwear={<FacePaint left={PINK} right={CYAN} hair={ORANGE} />}
            />
            <Bucket left="3cqh" />
        </div>
    );
}

/** A child who runs about under the sign-in form with a plate of gulal, trailing powder. */
function Runner() {
    return (
        <div className="fest-actor fest-patrol fs-holi-far" style={{ ...vars({ "--from": "max(407cqh, 57cqw)", "--to": "calc(100cqw - 64cqh)", "--rest": "78cqw" }), height: "100%", width: "50cqh", animationDuration: "15s", animationDelay: "-3s" }}>
            {[YELLOW, PINK, GREEN, ORANGE].map((color, i) => (
                <div key={i} className="fs-holi-trail" style={{ left: "0cqh", bottom: "56cqh", width: "26cqh", height: "26cqh", background: powder(color), animationDelay: `${-i * 0.4}s` }} />
            ))}
            <Person
                className="fest-actor"
                style={{ left: 0 }}
                height="80cqh"
                outfit="kurta"
                top={WHITE}
                bottom="#dbeafe"
                trim="#e7d9bd"
                skin="#c98a5b"
                hair="plaits"
                mouth="open"
                legs="walk"
                beat={0.36}
                leftArm={[120, 140]}
                rightArm={[62, 68]}
                rightHand={<Plate color={YELLOW} turn={65} />}
                front={
                    <>
                        <Splash x={28} y={48} r={5} color={PINK} turn={30} />
                        <Splash x={37} y={62} r={6} color={CYAN} turn={80} />
                        <Splash x={25} y={66} r={4} color={GREEN} turn={130} />
                    </>
                }
                headwear={<FacePaint left={PINK} right={CYAN} hair={ORANGE} />}
            />
        </div>
    );
}

/** Holi: children in white throwing powder and squirting coloured water at each other. */
export function HoliScene({ wide }: { wide?: boolean }) {
    if (!wide) {
        return (
            <>
                <WaterFight left="1cqw" />
                <BalloonChild left="calc(49cqw - 21cqh)" />
                <PowderFight right="1cqw" />
            </>
        );
    }
    return (
        <>
            <Runner />
            <WaterFight left="3cqw" />
            <BalloonChild left="max(min(177cqh, 100cqw - 60cqh), 24.5cqw)" />
            <PowderFight left="max(236cqh, 34cqw)" className="fs-holi-mid" />
        </>
    );
}
