import type { CSSProperties, ReactNode } from "react";
import { Person } from "./Person";
import "./BohagBihuScene.css";

const BEAT = 0.6;
const RED = "#c1121f";
const MUGA = "#dba237"; // the golden silk of Assam
const MUGA_LIGHT = "#f3cd74";

/** A small movement on every beat, in time with Person: turns between two angles round a point. */
const sway = (from: number, to: number, x: number, y: number) =>
    ({ "--a": `${from}deg`, "--b": `${to}deg`, transformOrigin: `${x}px ${y}px`, animationDuration: `${BEAT}s`, animationDelay: `${-BEAT}s` }) as CSSProperties;

/** A small hop: `beats` long, starting `late` beats after the others. */
const hop = (lift: number, beats: number, late = 0) =>
    ({ "--lift": `${lift}px`, animationDuration: `${beats * BEAT}s`, animationDelay: `${-(2 - late) * BEAT}s` }) as CSSProperties;

/** One of the girls' arms. It bends at the elbow, so that the hand can rest at the back of the waist. */
function DancerArm({ side, skin }: { side: 1 | -1; skin: string }) {
    const x = 32 - side * 9;
    return (
        <g className="fs-bohag-upper-arm" style={{ "--side": side, transformOrigin: `${x}px 41px` } as CSSProperties}>
            <path d={`M${x} 41v12`} stroke={skin} strokeWidth="5.200" strokeLinecap="round" />
            <path d={`M${x} 41v7.500`} stroke={RED} strokeWidth="7.200" strokeLinecap="round" />
            <path d={`M${x - 3.600} 50.500h7.200`} stroke={MUGA_LIGHT} strokeWidth="1.600" />
            <g className="fs-bohag-forearm" style={{ transformOrigin: `${x}px 53px` }}>
                <path d={`M${x} 53v11`} stroke={skin} strokeWidth="5" strokeLinecap="round" />
                <path d={`M${x - 3} 60.500h6`} stroke="#facc15" strokeWidth="2.600" />
                <circle cx={x} cy="65.500" r="3.400" fill={skin} />
            </g>
        </g>
    );
}

/** A girl dancing the Bihu: muga silk mekhela chador with red borders, kopou phool round her bun, red bindi. */
function Dancer({ height, skin = "#c98a5b", raised, className }: { height: string; skin?: string; raised?: boolean; className?: string }) {
    return (
        <svg viewBox="0 0 64 104" className={`${className ?? ""} ${raised ? "fs-bohag-raised" : ""}`} style={{ overflow: "visible", height }} aria-hidden="true" fill="none">
            <ellipse cx="32" cy="100.500" rx="17" ry="2.500" fill="#000" opacity=".18" />
            {[27, 37].map((x, i) => (
                <ellipse key={x} className="fest-bob" style={hop(-3, 1, i)} cx={x} cy="98" rx="5" ry="3" fill={skin} />
            ))}
            <g className="fs-bohag-phrase" style={{ transformOrigin: "32px 99px" }}>
                <g className="fest-swing" style={sway(-4, 4, 32, 99)}>
                    <g className="fest-bob" style={hop(-1.500, 0.500)}>
                        <g className="fest-swing" style={sway(5, -5, 32, 62)}>
                            {/* the end of the chador, hanging behind the shoulder */}
                            <g className="fest-swing" style={sway(-6, 5, 42, 41)}>
                                <path d="M39 39h7l5 32-8 1.500z" fill={MUGA} />
                                <path d="M42.600 68.500l8-1.200" stroke={RED} strokeWidth="2.600" />
                            </g>
                            <DancerArm side={1} skin={skin} />
                            <DancerArm side={-1} skin={skin} />

                            <path d="M29 33h6v6h-6z" fill={skin} />
                            <path d="M24 38h16q3.500 0 4 4l-1 21H21l-1-21q.500-4 4-4z" fill={RED} />
                            <path d="M34 38h6q3.500 0 4 4l-1 21H21v-8z" fill={MUGA_LIGHT} />
                            <path d="M34.500 38L20.800 55.500" stroke={RED} strokeWidth="2" />
                            <path d="M39 40.500L25 60" stroke={MUGA} strokeWidth="1" />
                            <path d="M26.500 38q5.500 7.500 11 0" stroke="#fde047" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.100 2.300" />

                            <g className="fest-swing" style={sway(-6, 6, 32, 36)}>
                                <circle cx="33" cy="6.500" r="7" fill="#2b1a12" />
                                <circle cx="18" cy="24" r="3" fill={skin} />
                                <circle cx="46" cy="24" r="3" fill={skin} />
                                <circle cx="32" cy="22" r="14" fill={skin} />
                                <path d="M17.500 23C16 11 23 6 32 6s16 5 14.500 17C44 16 38 12 32 11c-6 1-12 5-14.500 12z" fill="#2b1a12" />
                                {/* kopou phool: a spray of small orchids round the bun, down to the ear */}
                                <g strokeLinecap="round">
                                    <path d="M24.500 7q3-9 11-8 8 2 8 10 4 6 4 17" stroke="#db2777" strokeWidth="5.400" strokeDasharray="0.100 4.200" />
                                    <path d="M25.500 5q3-7 10-6 8 2 7.500 11 4 6 4 14" stroke="#f9a8d4" strokeWidth="3.200" strokeDasharray="0.100 4.200" />
                                </g>
                                <circle cx="18" cy="28.500" r="1.700" fill="#facc15" />
                                <circle cx="46" cy="28.500" r="1.700" fill="#facc15" />
                                <g className="fest-eyes">
                                    <circle cx="26.500" cy="24" r="1.900" fill="#1f130c" />
                                    <circle cx="37.500" cy="24" r="1.900" fill="#1f130c" />
                                </g>
                                <circle cx="22.500" cy="28.500" r="2.300" fill="#f87171" opacity=".5" />
                                <circle cx="41.500" cy="28.500" r="2.300" fill="#f87171" opacity=".5" />
                                <path d="M27.500 28.500q4.500 5 9 0z" fill="#fff" stroke="#b91c1c" strokeWidth="1.300" strokeLinejoin="round" />
                                <circle cx="32" cy="17.500" r="1.900" fill="#dc2626" />
                            </g>
                        </g>

                        {/* mekhela (skirt), with the front fold of the chador over it */}
                        <path d="M21 60h22l5.500 33q-16.500 5-33 0z" fill={MUGA} />
                        <path d="M16.300 89.500q15.700 4.800 31.400 0" stroke={RED} strokeWidth="5" />
                        <path d="M18 90.200l2.800 1.400 2.800-.6 2.800 1.600 2.800-1 2.800 1.300 2.800-1.300 2.800 1 2.800-1.600 2.800.6 2.800-1.400" stroke={MUGA_LIGHT} strokeWidth="1.100" />
                        <path d="M24 77.500l1.800 2.300-1.800 2.300-1.800-2.300zM32 80.500l1.800 2.300-1.800 2.300-1.800-2.300z" fill={RED} />
                        <path d="M21 60h22l3.800 22.500Q31 80 19.400 70z" fill={MUGA_LIGHT} />
                        <path d="M19.400 70Q31 80 46.800 82.500" stroke={RED} strokeWidth="2.400" />
                        <path d="M27 62.500l4 11M34 62.500l5 14" stroke={MUGA} strokeWidth="1" />
                        <path d="M20.800 61h22.400" stroke={RED} strokeWidth="2.200" />
                    </g>
                </g>
            </g>
        </svg>
    );
}

/** A gamosa tied round the head as a band, with its two woven ends hanging at the side. */
const GamosaBand = ({ knot = "right" }: { knot?: "left" | "right" }) => (
    <g transform={knot === "left" ? "matrix(-1 0 0 1 64 0)" : undefined}>
        <path d="M45 13l8 7-4 2.500-6-7zM45 14l3 11-4 .5-2-10z" fill="#fff" stroke={RED} strokeWidth="1.200" strokeLinejoin="round" />
        <path d="M17.600 18.500Q31 7.500 46.400 17.500L46.200 11Q32 1.500 18.300 12z" fill="#fff" />
        <path d="M17.800 17Q31 6.500 46.300 16M18.300 12.800Q32 2.300 46.200 11.800" stroke={RED} strokeWidth="1.500" />
        <circle cx="45.500" cy="14" r="2.600" fill={RED} />
    </g>
);

/** The Bihu dhol, hung from the neck: a barrel lying across the belly with a skin at each end. */
const HangingDhol = () => (
    <g>
        <path d="M17 51L27 37M47 51L37 37" stroke={RED} strokeWidth="2.400" />
        <path d="M15 50.500Q32 44.500 49 50.500v16Q32 72.500 15 66.500z" fill="#9a4a14" />
        <path d="M18 50.500l4 17 5-19 5 21 5-21 5 19 4-17" stroke="#fde9c4" strokeWidth="1.300" strokeLinejoin="round" />
        <path d="M22.500 48.600q-2 10 0 20M41.500 48.600q2 10 0 20" stroke={RED} strokeWidth="2" />
        <ellipse cx="15" cy="58.500" rx="3.600" ry="8.300" fill="#fff3dc" stroke="#5b2a0a" strokeWidth="1.500" />
        <ellipse cx="49" cy="58.500" rx="3.600" ry="8.300" fill="#fff3dc" stroke="#5b2a0a" strokeWidth="1.500" />
        <ellipse cx="49.300" cy="58.500" rx="1.500" ry="3.600" fill="#5b2a0a" />
    </g>
);

/** The pepa: a pipe with a buffalo horn at the end, held to the mouth in both hands. */
const Pepa = ({ skin }: { skin: string }) => (
    <g>
        <path d="M32.500 30.500L43 36.500" stroke="#edd09a" strokeWidth="3.600" strokeLinecap="round" />
        <path d="M42.500 33.500C51 38.500 57 35 58.500 22.500L68 21C68.500 40 56 48.500 40.500 39.500z" fill="#3a2a22" />
        <path d="M46 38.500C56 42 62 36 63.500 25" stroke="#8f6f59" strokeWidth="1.600" strokeLinecap="round" />
        <path d="M43 33l-2.600 7" stroke="#facc15" strokeWidth="2.600" strokeLinecap="round" />
        <path d="M58 25q.500-7-4.500-12l18.500-2.500q-4 6-3.800 13z" fill="#facc15" />
        <ellipse cx="62.800" cy="11.700" rx="9.400" ry="3" transform="rotate(-8 62.800 11.700)" fill="#a16207" stroke="#fde68a" strokeWidth="1.400" />
        <circle cx="48" cy="39.500" r="3.400" fill={skin} />
        <circle cx="62.500" cy="34" r="3.400" fill={skin} />
    </g>
);

/** A music note drifting up from a player. */
const Note = ({ left, top, drift, delay, color, pair }: { left: string; top: string; drift: number; delay: number; color: string; pair?: boolean }) => (
    <svg viewBox="0 0 24 24" className="fs-bohag-note" style={{ "--drift": `${drift}cqh`, position: "absolute", left, top, height: "14cqh", zIndex: -1, animationDelay: `${-delay}s` } as CSSProperties} aria-hidden="true" fill="none">
        {["#fff", color].map((shade, i) => (
            <g key={shade} stroke={shade} strokeWidth={i ? 2.600 : 6} strokeLinejoin="round" strokeLinecap="round">
                <path d={pair ? "M8 19V6l12-3v13" : "M11 19V4q1 5 7 6"} />
                <path d={pair ? "M5.500 19h.500M15.500 16h.500" : "M8.500 19h.500"} strokeWidth={i ? 6 : 9} />
            </g>
        ))}
    </svg>
);

type BoyProps = { height: string; skin?: string; className?: string };

/** What the boys have in common: cream shirt, white dhoti, gamosa round the head, dancing on the beat. */
const Boy = ({ className, children, ...person }: BoyProps & Omit<Parameters<typeof Person>[0], "outfit" | "top" | "bottom"> & { children?: ReactNode }) => (
    <div className={className} style={{ position: "relative" }}>
        <Person outfit="dhoti" top="#fdeec9" bottom="#fff" trim={RED} legs="dance" beat={BEAT} className="fs-bohag-boy" {...person} />
        {children}
    </div>
);

/** The red embroidery down the front of a boy's shirt. */
const Placket = () => (
    <g stroke={RED} strokeLinecap="round">
        <path d="M27.500 38.500q4.500 5 9 0M32 41v13" strokeWidth="1.800" />
        <path d="M28.500 44v9M35.500 44v9" strokeWidth="1.800" strokeDasharray="0.100 3" />
    </g>
);

/** A boy playing the dhol: a stick in one hand, the open palm of the other on the far skin. */
const Drummer = ({ skin = "#c98a5b", ...boy }: BoyProps) => (
    <Boy
        {...boy} skin={skin} mouth="open" leftArm={[84, 50]} rightArm={[28, 58]} front={<HangingDhol />} headwear={<GamosaBand />}
        leftHand={<path d="M-3 3L6-6q3-3 5-2.500" stroke="#a8641c" strokeWidth="2.600" strokeLinecap="round" />}
    >
        <Note left="-30%" top="26%" drift={-3} delay={1.200} color="#15803d" pair />
        <Note left="-22%" top="24%" drift={4} delay={3.600} color="#be123c" />
    </Boy>
);

/** A boy playing the pepa. */
const Piper = ({ skin = "#b97a4c", ...boy }: BoyProps) => (
    <Boy {...boy} skin={skin} leftArm={[-90, -90]} rightArm={[108, 108]} front={<Placket />} headwear={<><GamosaBand knot="left" /><Pepa skin={skin} /></>}>
        <Note left="112%" top="8%" drift={8} delay={0} color="#be123c" />
        <Note left="116%" top="12%" drift={10} delay={2.400} color="#b45309" pair />
    </Boy>
);

/** A boy keeping time with the taal, a pair of brass cymbals. */
const Cymbals = ({ skin = "#d49a6a", ...boy }: BoyProps) => {
    const plate = (side: 1 | -1) => (
        <g transform={`translate(${side * 3} 1)`}>
            <ellipse rx="3.600" ry="9" fill="#facc15" stroke="#a16207" strokeWidth="1.200" />
            <ellipse cx={side} rx="1.500" ry="3.600" fill="#fef3c7" />
        </g>
    );
    return <Boy {...boy} skin={skin} mouth="open" leftArm={[46, -10]} rightArm={[46, -10]} leftHand={plate(1)} rightHand={plate(-1)} front={<Placket />} headwear={<GamosaBand />} />;
};

/** An old tree at the edge of the field with kopou phool (foxtail orchids) hanging from its branch. */
function OrchidTree({ style }: { style: CSSProperties }) {
    const leaves = [[8, 25, -20], [17, 20, 10], [27, 21, -12], [37, 22, 20], [48, 19, 0], [57, 16, -30], [62, 19, 25]];
    return (
        <svg viewBox="0 0 64 100" className="fest-actor fs-bohag-tree" style={{ width: "64cqh", height: "100cqh", overflow: "visible", ...style }} aria-hidden="true" fill="none">
            <path d="M46 100c3-20 3-40-2-57-3-10-14-16-36-17 14-6 30-3 38 5 1-9 4-14 9-19l5 3c-6 8-7 15-6 25 3 22 2 44 6 62z" fill="#8a5a34" />
            <path d="M51 94c2-20 1-36-1-50" stroke="#6b4224" strokeWidth="1.600" strokeLinecap="round" />
            {[[10, 26, 30], [23, 27, 38], [36, 32, 28]].map(([x, y, length], i) => (
                <g key={x} className="fest-swing" style={{ ...sway(-6, 6, x, y), animationDuration: "2.4s", animationDelay: `${-i * 0.9 - 2.4}s` }}>
                    <path d={`M${x} ${y}q-7 5-6 15 7-5 6-15z`} fill="#4d9a3f" />
                    <g strokeLinecap="round" strokeDasharray="0.100 4.700">
                        <path d={`M${x - 2.200} ${y + 5}q5 ${length / 2} 2.500 ${length}`} stroke="#f9a8d4" strokeWidth="5.200" />
                        <path d={`M${x + 2.400} ${y + 7.300}q5 ${length / 2} 0 ${length - 4}`} stroke="#ec4899" strokeWidth="5.200" />
                        <path d={`M${x} ${y + 6.200}q5 ${length / 2} 1.500 ${length}`} stroke="#be185d" strokeWidth="3" />
                    </g>
                </g>
            ))}
            {leaves.map(([x, y, a]) => (
                <path key={x} d={`M${x} ${y}q-10-3-13-12 11 0 13 12zM${x} ${y}q0-10 9-15 3 10-9 15z`} fill={a > 0 ? "#4d9a3f" : "#6cb856"} transform={`rotate(${a} ${x} ${y})`} />
            ))}
        </svg>
    );
}

/** The field the troupe dances on. */
const Field = ({ wide }: { wide?: boolean }) => (
    <svg viewBox="0 0 100 30" width="135%" preserveAspectRatio="none" className={`fest-actor ${wide ? "fs-bohag-field-wide" : ""}`} style={{ left: 0, height: "38cqh" }} aria-hidden="true">
        <path d="M0 14C18 4 34 6 50 13S80 14 100 30H0z" fill="#b7dd97" />
        <path d="M0 21C20 14 38 22 58 19s30 3 42 11H0z" fill="#8cc56d" />
    </svg>
);

/** Bohag Bihu: girls dance the Bihu while boys play the dhol and the pepa, under a tree of kopou phool. */
export function BohagBihuScene({ wide }: { wide?: boolean }) {
    if (wide) {
        return (
            <>
                <Field wide />
                <OrchidTree style={{ left: "-6cqh", transform: "scaleX(-1)" }} />
                <div className="fs-bohag-row fs-bohag-row-wide">
                    <Cymbals height="84cqh" className="fs-bohag-large" />
                    <Dancer height="84cqh" />
                    <Dancer height="82cqh" skin="#d49a6a" className="fs-bohag-medium" raised />
                    <Drummer height="86cqh" />
                    <Dancer height="83cqh" skin="#b97a4c" raised />
                    <Dancer height="85cqh" className="fs-bohag-large" />
                    <Piper height="86cqh" className="fs-bohag-medium" />
                </div>
            </>
        );
    }
    return (
        <>
            <Field />
            <OrchidTree style={{ right: "-6cqh" }} />
            <div className="fs-bohag-row" style={{ left: "6cqh", right: "59cqh" }}>
                <Piper height="86cqh" />
                <Dancer height="83cqh" />
                <Dancer height="87cqh" skin="#d49a6a" raised />
                <Dancer height="83cqh" skin="#b97a4c" />
                <Drummer height="86cqh" />
            </div>
        </>
    );
}
