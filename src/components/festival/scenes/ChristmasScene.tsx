import type { CSSProperties } from "react";
import "../festival.css";
import "./scene.css";
import "./ChristmasScene.css";

const PRESENTS = [
    { box: "#2563eb", ribbon: "#facc15" },
    { box: "#db2777", ribbon: "#fcd34d" },
    { box: "#f59e0b", ribbon: "#b91c1c" },
];

/** A wrapped present, 20 wide and 23 high, hanging from the knot of its bow at (0, 0). */
function Present({ look }: { look: number }) {
    const { box, ribbon } = PRESENTS[look % PRESENTS.length];
    return (
        <>
            <path d="M0 5C-3-1-10-1-9 3c0 3 5 3 9 2 4 1 9 1 9-2 1-4-6-4-9 2z" fill="none" stroke={ribbon} strokeWidth="2.400" />
            <rect x="-9" y="9" width="18" height="14" rx="1.500" fill={box} />
            <rect x="-10.500" y="5" width="21" height="5.500" rx="1.500" fill={box} />
            <path d="M-9 10.500H9v1.500H-9z" fill="#000" opacity=".2" />
            <path d="M-2 5h4v18h-4z" fill={ribbon} />
        </>
    );
}

/** One of Santa's legs, hanging from the hip at (x, 80) with the sole at y = 116. */
function Leg({ x, far }: { x: number; far?: boolean }) {
    const timing = { animationDelay: far ? "-0.5s" : "0s" };
    const cloth = far ? "#8f1414" : "#b91c1c";
    const leather = far ? "#111827" : "#1f2937";
    return (
        <g className="fs-xmas-thigh" style={{ transformOrigin: `${x}px 80px`, ...timing }}>
            <path d={`M${x} 82v13`} stroke={cloth} strokeWidth="12" strokeLinecap="round" />
            <g className="fs-xmas-shin" style={{ transformOrigin: `${x}px 95px`, ...timing }}>
                <path d={`M${x} 95v7`} stroke={cloth} strokeWidth="11.500" strokeLinecap="round" />
                <path d={`M${x} 104v6`} stroke={leather} strokeWidth="11" />
                <g className="fs-xmas-boot" style={{ transformOrigin: `${x}px 110px`, ...timing }}>
                    <path d={`M${x - 5.5} 109a5.500 5.500 0 0 1 11 0c5 0 8.500 2 8.500 6v1H${x - 5.5}z`} fill={leather} />
                </g>
                <path d={`M${x - 5} 103h10`} stroke={far ? "#cbd5e1" : "#fff"} strokeWidth="5" strokeLinecap="round" />
            </g>
        </g>
    );
}

/** Santa Claus walking to the right with a sack on his back, taking presents out of it and dropping them. */
function Santa() {
    return (
        <svg viewBox="0 0 100 120" style={{ display: "block", height: "90cqh", width: "75cqh", overflow: "visible" }} aria-hidden="true" fill="none">
            <ellipse cx="54" cy="117" rx="27" ry="2.600" fill="#1e3a5f" opacity=".22" />
            <g className="fs-xmas-body">
                {/* the sack, with a few things looking out */}
                <g className="fest-swing" style={{ "--a": "-2deg", "--b": "2.500deg", transformOrigin: "44px 50px", animationDuration: "0.5s" } as CSSProperties}>
                    <path d="M20 44V31q0-5 4.500-5t4.500 5" stroke="#fff" strokeWidth="3.600" strokeLinecap="round" />
                    <path d="M20 44V31q0-5 4.500-5t4.500 5" stroke="#dc2626" strokeWidth="3.600" strokeDasharray="2.400 3.200" />
                    <path d="M29 34l10-3 4 12-10 4z" fill="#0ea5e9" />
                    <path d="M33 32.500l3-1 5 13-3 1z" fill="#fef3c7" />
                    <path d="M17 45C3 56-1 78 8 88c8 7 30 7 37 0 6-12 2-32-7-43z" fill="#b7793c" />
                    <path d="M36 45c9 11 14 31 9 43-3 3-9 4.500-15 5 9-12 11-31 6-48z" fill="#99602a" />
                    <path d="M12 58q-4 9-3 18M21 54q-3 6-3 11" stroke="#99602a" strokeWidth="1.800" strokeLinecap="round" />
                    <path d="M13 70l10-2 2 10-10 2z" fill="#15803d" />
                    <path d="M13 70l10-2 2 10-10 2z" stroke="#fde68a" strokeWidth="1" strokeDasharray="2 1.500" />
                    <rect x="13" y="41" width="29" height="7" rx="3.500" fill="#d9a066" />
                </g>

                <Leg x={60} far />
                <Leg x={54} />

                {/* coat */}
                <path d="M47 47C38 55 33 73 33 92h48c9-8 10-24 2-35-4-6-10-10-16-10z" fill="#dc2626" />
                <path d="M47 47C38 55 33 73 33 92h11c-2-16 0-32 9-45z" fill="#b91c1c" />
                <path d="M70 52c10 11 11 26 6 40" stroke="#fff" strokeWidth="5.500" />
                <path d="M34.500 76q26 9 50.500-.5" stroke="#1f2937" strokeWidth="7" />
                <rect x="69" y="73.500" width="11" height="10.500" rx="2" transform="rotate(-6 74 79)" fill="#1f2937" stroke="#facc15" strokeWidth="2.600" />
                <path d="M35 91.500h45" stroke="#fff" strokeWidth="8.500" strokeLinecap="round" />
                <path d="M35 95h45" stroke="#cbd9ea" strokeWidth="1.500" strokeLinecap="round" />

                {/* strap of the sack over the shoulder */}
                <path d="M38 46q8-4 14 2 6 6 14 12" stroke="#8a5424" strokeWidth="3.500" strokeLinecap="round" />

                {/* head */}
                <circle cx="50" cy="32" r="5" fill="#eef3f8" />
                <circle cx="63" cy="32" r="14" fill="#f3c6a0" />
                <path d="M49 31c-4 8-4 18 2 24 1 4 6 6 9 5 3 4 9 4 11 0 5 1 8-3 8-7 2-5 2-10-1-14-4 3-8 3-13 2-7 1-14-2-16-10z" fill="#f8fafc" />
                <path d="M55 50q2 4 5 5M66 53q2 3 1 5M74 50q0 3-2 5" stroke="#cbd9ea" strokeWidth="1.400" strokeLinecap="round" />
                <path d="M66 45.500q4 3 8-.5-1 5-4 5t-4-4.500z" fill="#991b1b" />
                <path d="M70 39c-4-3-12-1-14 5 5 3 11 1 14-2 3 3 8 4 12 1-1-5-8-7-12-4z" fill="#fff" stroke="#cbd9ea" strokeWidth=".9" />
                <circle cx="59.500" cy="36" r="2.800" fill="#f87171" opacity=".5" />
                <circle cx="76" cy="35.500" r="2.200" fill="#f87171" opacity=".5" />
                <circle cx="71.500" cy="36.500" r="3.300" fill="#ec9378" />
                <g className="fest-eyes">
                    <circle cx="65" cy="31" r="1.900" fill="#1f130c" />
                    <circle cx="74" cy="31" r="1.900" fill="#1f130c" />
                </g>
                <path d="M62 27.500q2.500-2 5-.5M72 27q2.500-1.200 4 .3" stroke="#fff" strokeWidth="1.900" strokeLinecap="round" />

                {/* hat */}
                <path d="M48 24C46 10 56 3 65 4.500c9 1.500 13 9 12.500 17.500z" fill="#dc2626" />
                <g className="fest-swing" style={{ "--a": "-7deg", "--b": "9deg", transformOrigin: "61px 9px", animationDuration: "0.5s", animationDelay: "-0.15s" } as CSSProperties}>
                    <path d="M67 4.700C54 0 38 3 33 18l8 2c4-6 12-7 21-5z" fill="#c81e1e" />
                    <circle cx="36" cy="21.500" r="5.600" fill="#fff" />
                </g>
                <path d="M48 25.500q14-7 29.500-3" stroke="#fff" strokeWidth="7.500" strokeLinecap="round" />

                {/* the arm that hands out the presents */}
                <g className="fs-xmas-arm" style={{ transformOrigin: "54px 56px" }}>
                    {PRESENTS.map((_, i) => (
                        <g key={i} transform="translate(54 83) scale(1.2)">
                            <g className="fs-xmas-held" style={{ animationDelay: `${3 * i - 8}s` }}>
                                <Present look={i} />
                            </g>
                        </g>
                    ))}
                    <path d="M54 56v16" stroke="#991b1b" strokeWidth="14" strokeLinecap="round" />
                    <path d="M54 56v16" stroke="#e53935" strokeWidth="12" strokeLinecap="round" />
                    <circle cx="54" cy="82" r="5.300" fill="#166534" />
                    <path d="M49 75.500h10" stroke="#fff" strokeWidth="6.500" strokeLinecap="round" />
                </g>
            </g>
        </svg>
    );
}

/** A present that leaves Santa's hand `at` seconds into his round and comes to rest at `x`. */
function DroppedPresent({ at, x, look, mirrored }: { at: number; x: string; look: number; mirrored?: boolean }) {
    return (
        <div className="fs-xmas-window" style={{ "--at": `${at}s`, left: x, transform: mirrored ? "scaleX(-1)" : undefined } as CSSProperties}>
            <div className="fs-xmas-mark" />
            <svg className="fs-xmas-gift" viewBox="-12 -1 24 24" style={{ display: "block", width: "100%", height: "100%", overflow: "visible" }} aria-hidden="true">
                <Present look={look} />
            </svg>
        </div>
    );
}

/** A fir tree with snow on its branches, and with lights if it is near enough. */
function Fir({ height, left, bottom, lights, pale }: { height: number; left: string; bottom: number; lights?: boolean; pale?: boolean }) {
    const [a, b, c] = pale ? ["#3f8f78", "#378069", "#2f725d"] : ["#1f9d57", "#17874a", "#12723d"];
    return (
        <svg className="fest-actor" viewBox="0 0 60 84" style={{ display: "block", overflow: "visible", height: `${height}cqh`, left, bottom: `${bottom}cqh`, opacity: pale ? 0.8 : 1 }} aria-hidden="true">
            <path d="M26 72h8v11h-8z" fill="#7c4a21" />
            <path d="M30 34L56 70q-26 8-52 0z" fill={c} />
            <path d="M30 34l12 17q-3 5-6 1-3 6-7 0-3 5-6 0-3 3-5-1z" fill="#f1f7ff" />
            <path d="M30 18l21 32q-21 7-42 0z" fill={b} />
            <path d="M30 18l11 17q-3 4-6 0-2 5-6 0-3 5-5 0-3 2-5-1z" fill="#f1f7ff" />
            <path d="M30 2l15 28q-15 5-30 0z" fill={a} />
            <path d="M30 2l8 15q-3 4-5 0-3 5-6 0-2 3-5 0z" fill="#fff" />
            {lights && <path d="M30-7l2.700 5.400 6 .9-4.300 4.200 1 6-5.400-2.800-5.400 2.800 1-6-4.300-4.200 6-.9z" fill="#facc15" />}
            {lights && [[20, 27, "#fde047"], [38, 28, "#f87171"], [16, 46, "#60a5fa"], [31, 45, "#fde047"], [44, 47, "#f9a8d4"], [12, 66, "#f87171"], [27, 65, "#fde047"], [43, 66, "#60a5fa"]].map(([x, y, colour], i) => (
                <circle key={i} className="fest-blink" cx={x} cy={y} r="2.100" fill={String(colour)} style={{ animationDelay: `${-i * 0.7}s` }} />
            ))}
        </svg>
    );
}

/** A snowman waving with one twig arm. */
function Snowman() {
    return (
        <svg className="fest-actor fs-xmas-snowman" viewBox="0 0 60 84" style={{ display: "block", overflow: "visible", height: "62cqh", left: "var(--x, 38cqw)", bottom: "11cqh" }} aria-hidden="true" fill="none">
            <ellipse cx="30" cy="82" rx="24" ry="3" fill="#1e3a5f" opacity=".18" />
            <path d="M14 50L2 40M5 42.500L2 46" stroke="#6b4423" strokeWidth="2.200" strokeLinecap="round" />
            <g className="fest-swing" style={{ "--a": "-12deg", "--b": "16deg", transformOrigin: "46px 48px", animationDuration: "0.9s" } as CSSProperties}>
                <path d="M46 48l12-14M54 38.500l5 1" stroke="#6b4423" strokeWidth="2.200" strokeLinecap="round" />
            </g>
            <circle cx="30" cy="62" r="21" fill="#fff" />
            <path d="M44 46.500a21 21 0 0 1-26 32.500 23 23 0 0 0 26-32.500z" fill="#d5e3f3" />
            <circle cx="30" cy="28" r="15" fill="#fff" />
            <path d="M18 41q12 6 24 0" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
            <path d="M39 42l3 13" stroke="#b91c1c" strokeWidth="6" strokeLinecap="round" />
            <circle cx="25" cy="26" r="1.900" fill="#1f2937" />
            <circle cx="35" cy="26" r="1.900" fill="#1f2937" />
            <path d="M30 29.500l12 2.500-12 2z" fill="#f97316" />
            <path d="M24 34q4 4 9 2.500" stroke="#1f2937" strokeWidth="1.400" strokeLinecap="round" />
            <circle cx="29" cy="56" r="1.800" fill="#1f2937" />
            <circle cx="29" cy="64" r="1.800" fill="#1f2937" />
            <path d="M19 16h22" stroke="#1f2937" strokeWidth="3.500" strokeLinecap="round" />
            <path d="M22 3h16v13H22z" fill="#1f2937" />
            <path d="M22 11.500h16v3H22z" fill="#dc2626" />
        </svg>
    );
}

/** Snowy ground: a pale bank behind and a white one in front. On the card it runs out softly on the left. */
function Snow({ wide }: { wide?: boolean }) {
    return (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" style={{ position: "absolute", left: 0, bottom: 0, width: "100%", height: "40cqh" }} aria-hidden="true">
            <path d={wide ? "M0 18C12 6 24 10 36 17S60 22 72 12 92 8 100 14V40H0z" : "M0 40C8 20 16 9 28 12S46 23 60 18 84 3 100 9V40z"} fill="#b9d3ea" />
            <path d={wide ? "M0 26C14 20 26 29 42 26S70 19 82 24 94 28 100 25V40H0z" : "M0 40C5 28 12 24 24 26S48 29 62 26 88 21 100 25V40z"} fill="#fff" />
        </svg>
    );
}

/** Christmas: Santa Claus walks through the snow and drops presents as he goes. */
export function ChristmasScene({ wide }: { wide?: boolean }) {
    if (wide) {
        return (
            <>
                <div className="fs-xmas-spare">
                    <Fir height={70} left="9cqw" bottom={24} pale />
                    <Fir height={58} left="47cqw" bottom={20} pale />
                    <Fir height={62} left="84cqw" bottom={24} pale />
                </div>
                <Snow wide />
                <Fir height={77} left="2cqw" bottom={12} lights />
                <div className="fs-xmas-spare">
                    <Fir height={68} left="24cqw" bottom={13} lights />
                    <Fir height={76} left="54cqw" bottom={13} lights />
                </div>
                <Snowman />
                <Fir height={64} left="min(93cqw, 100cqw - 48cqh)" bottom={13} lights />
                <div className="fs-xmas-wide">
                    <div className="fest-actor fs-xmas-walk" style={{ left: 0, bottom: "7cqh" }}>
                        <Santa />
                    </div>
                    {Array.from({ length: 11 }, (_, i) => (
                        <DroppedPresent key={i} at={4 + 3 * i} look={i + 1} x={`${106.3 + 135 * i}cqh`} />
                    ))}
                </div>
            </>
        );
    }
    return (
        <>
            <Fir height={58} left="21cqw" bottom={26} pale />
            <Fir height={66} left="85cqw" bottom={26} pale />
            <Snow />
            <Fir height={76} left="6cqw" bottom={13} lights />
            <Fir height={66} left="56cqw" bottom={13} lights />
            <div className="fs-xmas-card">
                <div className="fest-actor fs-xmas-turn" style={{ left: "100cqw", bottom: "7cqh" }}>
                    <Santa />
                </div>
                <DroppedPresent at={4} look={1} x="calc(100cqw - 109.3cqh)" mirrored />
                <DroppedPresent at={7} look={2} x="calc(100cqw - 244.3cqh)" mirrored />
                <DroppedPresent at={10} look={3} x="calc(100cqw - 324.7cqh)" />
                <DroppedPresent at={13} look={4} x="calc(100cqw - 189.7cqh)" />
                <DroppedPresent at={16} look={5} x="calc(100cqw - 54.7cqh)" />
            </div>
        </>
    );
}
