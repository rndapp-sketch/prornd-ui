import type { CSSProperties, ReactNode } from "react";
import "./scene.css";

/**
 * The cartoon figure used in the festival scenes. Drawn in a 64 x 104 box, feet at y = 100, facing the
 * viewer. Shoulders are at (23, 41) and (41, 41), hips at (27, 66) and (37, 66), the head is centred on (32, 22).
 */
export interface PersonProps {
    /** Height of the figure as a CSS length, e.g. "80cqh". */
    height: string;
    outfit: "kurta" | "shirt" | "frock" | "dhoti" | "mekhela";
    /** Main colour, second colour (trousers, skirt, dhoti) and trim (borders, sash). */
    top: string;
    bottom: string;
    trim?: string;
    skin?: string;
    hair?: "short" | "bun" | "plaits" | "bob";
    hairColor?: string;
    /** Arm angles in degrees to swing between: 0 hangs down, 90 is straight out sideways, 180 is up. Negative crosses the body. */
    leftArm?: [number, number];
    rightArm?: [number, number];
    /** Things held, drawn with the hand at (0, 0). They turn with the arm; the arm points along +y. */
    leftHand?: ReactNode;
    rightHand?: ReactNode;
    /** "walk" swings the legs, "dance" steps side to side and sways the body. */
    legs?: "stand" | "walk" | "dance";
    /** Seconds for one swing of the arms and legs. */
    beat?: number;
    /** Seconds to offset the movement by, so that a group is not in lockstep. */
    offset?: number;
    mouth?: "smile" | "open";
    bindi?: boolean;
    /** Drawn over the hair (hat, flowers), over the chest but under the arms (drum), and over everything (paint). */
    headwear?: ReactNode;
    front?: ReactNode;
    over?: ReactNode;
    style?: CSSProperties;
    className?: string;
}

const swing = (from: number, to: number, x: number, y: number, seconds: number, delay: number) =>
    ({
        "--a": `${from}deg`,
        "--b": `${to}deg`,
        transformOrigin: `${x}px ${y}px`,
        animationDuration: `${seconds}s`,
        animationDelay: `${delay}s`,
    }) as CSSProperties;

export function Person({
    height, outfit, top, bottom, trim = "#facc15", skin = "#c98a5b", hair = "short", hairColor = "#2b1a12",
    leftArm = [8, 20], rightArm = [8, 20], leftHand, rightHand, legs = "stand", beat = 0.6, offset = 0,
    mouth = "smile", bindi, headwear, front, over, style, className,
}: PersonProps) {
    const delay = -offset - beat; // always already moving
    const stride = legs === "walk" ? 24 : legs === "dance" ? 12 : 0;
    const longSkirt = outfit === "mekhela";
    const bare = outfit === "frock" || outfit === "shirt";

    const leg = (x: number, a: number, b: number) => (
        <g className="fest-swing" style={swing(a, b, x, 66, beat, delay)}>
            {bare && <path d={`M${x} 68V95`} stroke={skin} strokeWidth="6.500" strokeLinecap="round" />}
            {outfit === "shirt" && <path d={`M${x} 66V80`} stroke={bottom} strokeWidth="9" strokeLinecap="round" />}
            {outfit === "kurta" && <path d={`M${x} 68V94`} stroke={bottom} strokeWidth="8" strokeLinecap="round" />}
            {outfit === "dhoti" && (
                <>
                    <path d={`M${x} 80V95`} stroke={skin} strokeWidth="6" strokeLinecap="round" />
                    <path d={`M${x - 6} 64h12q3 12-2 22h-8q-5-10-2-22z`} fill={bottom} />
                    <path d={`M${x - 4} 86h8`} stroke={trim} strokeWidth="1.800" />
                </>
            )}
            <ellipse cx={x} cy="98" rx="5.200" ry="3" fill={longSkirt || outfit === "dhoti" ? skin : "#3b2418"} />
        </g>
    );

    const arm = (side: -1 | 1, range: [number, number], held: ReactNode) => {
        const x = 32 + side * 9;
        return (
            <g className="fest-swing" style={swing(-side * range[0], -side * range[1], x, 41, beat, delay)}>
                <path d={`M${x} 41v21`} stroke={skin} strokeWidth="5.500" strokeLinecap="round" />
                <path d={`M${x} 41v9`} stroke={outfit === "mekhela" ? trim : top} strokeWidth="7.500" strokeLinecap="round" />
                {held && <g transform={`translate(${x} 64)`}>{held}</g>}
                <circle cx={x} cy="64" r="3.400" fill={skin} />
            </g>
        );
    };

    return (
        <svg viewBox="0 0 64 104" className={className} style={{ display: "block", overflow: "visible", height, ...style }} aria-hidden="true" fill="none">
            <ellipse cx="32" cy="101" rx="16" ry="2.500" fill="#000" opacity=".18" />
            <g
                className="fest-bob"
                style={{
                    "--lift": legs === "stand" ? "-1px" : "-3px",
                    "--tilt-a": legs === "dance" ? "-4deg" : "0deg",
                    "--tilt-b": legs === "dance" ? "4deg" : "0deg",
                    transformOrigin: "32px 100px",
                    animationDuration: `${legs === "walk" ? beat / 2 : beat}s`,
                    animationDelay: `${delay}s`,
                } as CSSProperties}
            >
                {/* hair behind the head */}
                {hair === "plaits" && (
                    <g stroke={hairColor} strokeWidth="5" strokeLinecap="round" strokeDasharray="0.100 5.500">
                        <path d="M19 26q-5 10-4 22M45 26q5 10 4 22" />
                    </g>
                )}
                {hair === "bob" && <path d="M17 22a15 15 0 0 1 30 0v13H17z" fill={hairColor} />}
                {hair === "bun" && <circle cx="32" cy="6.500" r="6.500" fill={hairColor} />}

                {leg(27, stride, -stride)}
                {leg(37, -stride, stride)}

                {/* body */}
                <path d="M29 33h6v6h-6z" fill={skin} />
                {outfit === "kurta" && (
                    <>
                        <path d="M23 38h18q3 0 3 4l2 34H18l2-34q0-4 3-4z" fill={top} />
                        <path d="M32 38v16M18.300 74.500h27.400" stroke={trim} strokeWidth="2" />
                    </>
                )}
                {outfit === "shirt" && (
                    <>
                        <path d="M23 38h18q3 0 3 4v26H20V42q0-4 3-4z" fill={top} />
                        <path d="M20 58h24" stroke={trim} strokeWidth="3" />
                    </>
                )}
                {outfit === "frock" && (
                    <>
                        <path d="M23 38h18q3 0 3 4l-1 14 7 24q-18 6-36 0l7-24-1-14q0-4 3-4z" fill={top} />
                        <path d="M21 57h22" stroke={trim} strokeWidth="3.500" />
                        <path d="M14.500 79q17.500 6 35 0" stroke={bottom} strokeWidth="3" />
                    </>
                )}
                {outfit === "dhoti" && (
                    <>
                        <path d="M23 38h18q3 0 3 4v24H20V42q0-4 3-4z" fill={top} />
                        <path d="M19 62h26v5H19z" fill="#fffdf7" />
                        <path d="M19 62.500h26M19 66.500h26" stroke={trim} strokeWidth="1.400" />
                        <path d="M38 66l5 14-6 1-3-14z" fill="#fffdf7" stroke={trim} strokeWidth="1" />
                    </>
                )}
                {outfit === "mekhela" && (
                    <>
                        <path d="M21 62h22l5 33q-16 4-32 0z" fill={bottom} />
                        <path d="M16.800 90q15.200 4 30.400 0" stroke={trim} strokeWidth="4" />
                        <path d="M20 80l3-3 3 3 3-3 3 3 3-3 3 3 3-3 3 3" stroke={trim} strokeWidth="1.200" />
                        <path d="M23 38h18q3 0 3 4v22H20V42q0-4 3-4z" fill={trim} />
                        <path d="M22 38h11l11 26v14l-8-1L20 46z" fill={top} />
                        <path d="M33 38l11 26" stroke={trim} strokeWidth="1.800" />
                    </>
                )}
                {front}
                {arm(-1, leftArm, leftHand)}
                {arm(1, rightArm, rightHand)}

                {/* head */}
                <circle cx="18" cy="24" r="3" fill={skin} />
                <circle cx="46" cy="24" r="3" fill={skin} />
                <circle cx="32" cy="22" r="14" fill={skin} />
                {hair === "short" ? (
                    <path d="M17.500 22C16 10 24 5 33 6c9 0 15 7 13.500 16-2-6-6-8-9-9-5 3-13 3-17 2-1.500 2-2.500 4-3 7z" fill={hairColor} />
                ) : (
                    <path d="M17.500 23C16 11 23 6 32 6s16 5 14.500 17C44 16 38 12 32 11c-6 1-12 5-14.500 12z" fill={hairColor} />
                )}
                <g className="fest-eyes" style={{ animationDelay: `${-offset * 2 - 1}s` }}>
                    <circle cx="26.500" cy="24" r="1.900" fill="#1f130c" />
                    <circle cx="37.500" cy="24" r="1.900" fill="#1f130c" />
                </g>
                <circle cx="22.500" cy="28.500" r="2.300" fill="#f87171" opacity=".45" />
                <circle cx="41.500" cy="28.500" r="2.300" fill="#f87171" opacity=".45" />
                {mouth === "open" ? <path d="M27.500 28.500h9q-1 5.500-4.500 5.500t-4.500-5.500z" fill="#7f1d1d" /> : <path d="M28 29q4 3.500 8 0" stroke="#7f1d1d" strokeWidth="1.500" strokeLinecap="round" />}
                {bindi && <circle cx="32" cy="17.500" r="1.700" fill="#dc2626" />}
                {headwear}
            </g>
            {over}
        </svg>
    );
}
