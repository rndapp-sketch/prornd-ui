import type { CSSProperties } from "react";
import { Jet } from "../art";
import { Person, type PersonProps } from "./Person";
import "./RepublicDayScene.css";

const SAFFRON = "#ff8a1f";
const WHITE = "#ffffff";
const GREEN = "#1f9d4d";
const NAVY = "#1e2a6b";

/** Seconds for one step. Every marcher uses it with no offset, so that the contingent is in step. */
const BEAT = 0.5;

const vars = (values: Record<string, string>) => values as CSSProperties;

/** A parade cap with a fan-shaped plume. */
const Turra = ({ cap, plume }: { cap: string; plume: string }) => (
    <g>
        <path d="M26 7L20-4q12-7 24 0L38 7z" fill={plume} stroke={NAVY} strokeWidth="1" strokeLinejoin="round" />
        <path d="M32 7V-6M29 7l-5-12M35 7l5-12" stroke={NAVY} strokeOpacity=".3" />
        <path d="M17.500 17C17 3 47 3 46.500 17q-14.500-6-29 0z" fill={cap} />
        <path d="M18 14.500q14-6 28 0" stroke="#facc15" strokeWidth="2" />
        <circle cx="32" cy="9" r="2" fill="#facc15" />
    </g>
);

type MarcherProps = { left?: string; right?: string; className?: string; plume: string } & Pick<PersonProps, "top" | "bottom" | "trim" | "skin" | "hair">;

/** A child marching in the parade, arms swinging opposite to each other. */
function Marcher({ left, right, className = "", plume, ...look }: MarcherProps) {
    return (
        <Person
            outfit="kurta"
            legs="walk"
            beat={BEAT}
            {...look}
            className={`fest-actor ${className}`}
            style={{ left, right }}
            height="72cqh"
            leftArm={[4, 46]}
            rightArm={[46, 4]}
            headwear={<Turra cap={look.top} plume={plume} />}
        />
    );
}

/** A drumstick held at the origin. `side` is -1 for the left hand, 1 for the right; the two take turns. */
const Stick = ({ side }: { side: -1 | 1 }) => (
    <g
        className="fest-swing"
        style={{
            ...vars({ "--a": `${side * 5}deg`, "--b": `${side * -30}deg` }),
            transformOrigin: "0 0",
            animationDuration: `${BEAT / 2}s`,
            animationDelay: side < 0 ? "0s" : `${-BEAT / 2}s`,
        }}
    >
        <path d="M0 0V-18" stroke="#7c4a1e" strokeWidth="1.800" strokeLinecap="round" />
        <circle cy="-18" r="2.400" fill="#fef3c7" stroke="#7c4a1e" strokeWidth=".8" />
    </g>
);

/** The side drum, slung across the chest. */
const drum = (
    <g>
        <path d="M24 40l17 13" stroke="#fef3c7" strokeWidth="1.800" />
        <path d="M21 52v14q11 5 22 0V52z" fill={SAFFRON} stroke={NAVY} strokeWidth="1" />
        <path d="M21 54l5.500 12 5.500-11 5.500 11 5.500-12" stroke={WHITE} strokeWidth="1.400" strokeLinejoin="round" />
        <path d="M21 66q11 5 22 0" stroke={GREEN} strokeWidth="3" />
        <ellipse cx="32" cy="52" rx="11" ry="3.400" fill="#fef3c7" stroke={NAVY} strokeWidth="1" />
    </g>
);

/** The child at the head of the contingent, beating time. */
const Drummer = ({ left }: { left: string }) => (
    <Person
        outfit="kurta"
        legs="walk"
        beat={BEAT}
        className="fest-actor"
        style={{ left }}
        height="72cqh"
        top="#1d4ed8"
        bottom={WHITE}
        trim="#facc15"
        skin="#b97a4b"
        leftArm={[42, 48]}
        rightArm={[48, 42]}
        leftHand={<Stick side={-1} />}
        rightHand={<Stick side={1} />}
        front={drum}
        headwear={<Turra cap="#1d4ed8" plume={SAFFRON} />}
    />
);

/** A bunch of balloons held by their strings; `turn` undoes the angle of the arm. */
const Balloons = ({ turn }: { turn: number }) => (
    <g transform={`rotate(${turn})`}>
        <g className="fs-rep-sway">
            <path d="M0 2Q-9-6-10-18M0 2v-25M0 2q9-7 10-19" stroke={NAVY} strokeOpacity=".6" strokeWidth=".8" />
            <ellipse cx="-10" cy="-26" rx="7" ry="8.500" fill={SAFFRON} />
            <ellipse cx="10" cy="-25" rx="7" ry="8.500" fill={GREEN} />
            <ellipse cy="-32" rx="7" ry="8.500" fill={WHITE} stroke="#94a3b8" strokeWidth=".8" />
            <path d="M-13-29q1-3 3-4M7-28q1-3 3-4M-3-35q1-3 3-4" stroke="#cbd5e1" strokeWidth="1.400" strokeLinecap="round" />
        </g>
    </g>
);

/** A child cheering the parade on with balloons. */
const Spectator = ({ left, right, className = "" }: { left?: string; right?: string; className?: string }) => (
    <Person
        outfit="frock"
        top="#2563eb"
        bottom={WHITE}
        trim="#facc15"
        skin="#d69a6a"
        hair="plaits"
        mouth="open"
        beat={0.6}
        className={`fest-actor ${className}`}
        style={{ left, right }}
        height="70cqh"
        leftArm={[115, 155]}
        rightArm={[136, 148]}
        rightHand={<Balloons turn={142} />}
    />
);

/** Three jets in formation, trailing saffron, white and green smoke. */
const Flypast = ({ bottom, delay, rest, className = "" }: { bottom: number; delay: number; rest: string; className?: string }) => (
    <div
        className={`fest-actor fest-cross ${className}`}
        style={{ ...vars({ "--from": "-80cqh", "--to": "calc(100cqw + 10cqh)", "--rest": rest }), left: 0, bottom: `${bottom}cqh`, animationDuration: "9s", animationDelay: `${delay}s` }}
    >
        {[SAFFRON, WHITE, GREEN].map((color) => (
            // the middle jet leads
            <Jet key={color} color={color} style={{ height: "7cqh", width: "49cqh", marginLeft: color === WHITE ? "8cqh" : 0 }} />
        ))}
    </div>
);

/** The parade road the children march on. */
const Road = () => (
    <>
        <div className="fest-actor" style={{ left: 0, width: "100cqw", height: "7cqh", borderRadius: "1cqh 1cqh 0 0", background: "#c2683f" }} />
        <div className="fest-actor" style={{ left: 0, width: "100cqw", bottom: "6cqh", height: "1.200cqh", background: "#fff", opacity: 0.8 }} />
    </>
);

/** A pair who march up and down under the sign-in form. */
const Patrol = () => (
    <div
        className="fest-actor fest-patrol fs-rep-far"
        style={{ ...vars({ "--from": "max(492cqh, 64cqw)", "--to": "calc(100cqw - 92cqh)", "--rest": "76cqw" }), height: "100%", width: "86cqh", animationDuration: "18s", animationDelay: "-3s" }}
    >
        <Marcher left="0" plume={GREEN} top="#f97316" bottom={WHITE} trim="#fff7ed" skin="#a9683f" />
        <Marcher left="42cqh" plume={SAFFRON} top="#15803d" bottom={WHITE} trim="#fff7ed" skin="#c98a5b" hair="bob" />
    </div>
);

/** Republic Day: children marching in a parade, with a tricolour flypast overhead. */
export function RepublicDayScene({ wide }: { wide?: boolean }) {
    return (
        <>
            <Flypast bottom={78} delay={-4} rest={wide ? "62cqw" : "40cqw"} />
            {wide && <Flypast bottom={77} delay={-8.500} rest="16cqw" className="fs-rep-mid" />}
            <Road />
            {wide && <Patrol />}
            <Drummer left={wide ? "2cqw" : "1cqw"} />
            <Marcher left={wide ? "max(min(126cqh, 100cqw - 118cqh), 18.500cqw)" : "28.500cqw"} plume={SAFFRON} top="#f97316" bottom={WHITE} trim="#fff7ed" skin="#d69a6a" />
            <Marcher left={wide ? "max(252cqh, 33cqw)" : "57cqw"} className={wide ? "fs-rep-mid" : ""} plume={GREEN} top="#15803d" bottom={WHITE} trim="#fff7ed" skin="#c98a5b" hair="bob" />
            <Spectator left={wide ? "max(377cqh, 49cqw)" : undefined} right={wide ? undefined : "4cqw"} className={wide ? "fs-rep-mid" : ""} />
        </>
    );
}
