import { Component, Suspense, lazy, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFestival } from "@/hooks/useFestival";
import { isPreviewing, type Festival } from "@/lib/festivals";
import { pictureUrl, type ElementName, type Motion, type ThemeElement } from "@/lib/festivalConfig";
import { Diya, Splat, GulalPot, Tree, SantaHat, Snowflake, Japi, Meji, Kite, Chakra, Popper, Rocket, Burst, PartyHat, Constitution, Rosette } from "./art";
import { SkyWords } from "./SkyWords";
import "./festival.css";
import "./scenes/scene.css";

/**
 * Festival decorations for the app. Every component here renders nothing (or just its children) on an
 * ordinary day, and leaves out whatever is switched off in the backend (DocType "Festival Theme"), where
 * a drawing can also be replaced by an uploaded picture. Dates, colours and greetings come through
 * src/lib/festivals.ts.
 */

/* ------------------------------------------------------------------------------------------------ */

type Id = Festival["id"];

/** The row of a decoration that is switched on, or undefined when it is off. */
const row = (festival: Festival | null, element: ElementName) => festival?.elements[element]?.[0];

const HERO: Record<Id, ReactNode> = {
    "new-year": <Popper className="h-16 w-16" />,
    "magh-bihu": <Meji className="h-14 w-14" />,
    "republic-day": <Constitution className="h-16 w-16" />,
    holi: <GulalPot color="#fde047" className="h-14 w-14" />,
    "bohag-bihu": <Japi className="h-16 w-16" />,
    "independence-day": <Chakra className="h-14 w-14" />,
    diwali: <Diya className="h-14 w-14" />,
    christmas: <Tree className="h-16 w-16" />,
    custom: <Popper className="h-16 w-16" />,
};

type SceneProps = { wide?: boolean };

/** The animated scenes, fetched only when there is something to celebrate. */
const SCENES: Partial<Record<Id, ComponentType<SceneProps>>> = {
    "new-year": lazy(() => import("./scenes/NewYearScene").then((m) => ({ default: m.NewYearScene }))),
    "magh-bihu": lazy(() => import("./scenes/MaghBihuScene").then((m) => ({ default: m.MaghBihuScene }))),
    "republic-day": lazy(() => import("./scenes/RepublicDayScene").then((m) => ({ default: m.RepublicDayScene }))),
    holi: lazy(() => import("./scenes/HoliScene").then((m) => ({ default: m.HoliScene }))),
    "bohag-bihu": lazy(() => import("./scenes/BohagBihuScene").then((m) => ({ default: m.BohagBihuScene }))),
    "independence-day": lazy(() => import("./scenes/IndependenceDayScene").then((m) => ({ default: m.IndependenceDayScene }))),
    diwali: lazy(() => import("./scenes/DiwaliScene").then((m) => ({ default: m.DiwaliScene }))),
    christmas: lazy(() => import("./scenes/ChristmasScene").then((m) => ({ default: m.ChristmasScene }))),
};

/** A decoration must never take the page down with it, e.g. when a scene fails to download. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    render() {
        return this.state.failed ? null : this.props.children;
    }
}

const WALKS: Partial<Record<Motion, { className: string; from: string; to: string }>> = {
    "Walk across": { className: "fest-cross", from: "-100%", to: "100cqw" },
    "Walk there and back": { className: "fest-patrol", from: "0cqw", to: "calc(100cqw - 100%)" },
};

/** Uploaded pictures standing, swaying, floating or walking on a scene. */
function Pictures({ rows }: { rows: ThemeElement[] }) {
    return rows.map((item, i) => {
        const walk = WALKS[item.motion];
        const src = pictureUrl(item.picture);
        // a floating picture rises by 14% of its height, so it is drawn smaller to stay inside the scene
        const height = `${item.motion === "Float" ? item.size * 0.86 : item.size}%`;
        return walk ? (
            <img
                key={i}
                src={src}
                alt=""
                className={cn("fest-actor w-auto max-w-none", walk.className)}
                style={{ left: 0, height, "--from": walk.from, "--to": walk.to, animationDuration: `${14 + i * 3}s`, animationDelay: `${-i * 5}s` } as CSSProperties}
            />
        ) : (
            <span key={i} className="fest-actor -translate-x-1/2" style={{ left: `${((i + 1) * 100) / (rows.length + 1)}%`, height }}>
                <img
                    src={src}
                    alt=""
                    className={cn("h-full w-auto max-w-none", item.motion === "Sway" && "fest-picture-sway", item.motion === "Float" && "fest-picture-float")}
                />
            </span>
        );
    });
}

type SceneElement = "Card scene" | "Login scene";

const hasStage = (festival: Festival, element: SceneElement) =>
    (festival.elements[element] ?? []).some((item) => item.picture || SCENES[festival.id]);

/** The festival's animated scene and any uploaded pictures, filling the parent. */
function Stage({ festival, element, wide }: { festival: Festival; element: SceneElement; wide?: boolean }) {
    const rows = festival.elements[element] ?? [];
    // a row without a picture stands for the built-in scene
    const Scene = rows.some((item) => !item.picture) ? SCENES[festival.id] : undefined;
    return (
        <div aria-hidden="true" className="fest-stage">
            {Scene && (
                <Quiet>
                    <Suspense fallback={null}>
                        <Scene wide={wide} />
                    </Suspense>
                </Quiet>
            )}
            <Pictures rows={rows.filter((item) => item.picture)} />
        </div>
    );
}

const PARTICLES: Record<Id, { move: "fall" | "rise" | "puff"; colors: string[]; size: [number, number]; shape: string }> = {
    "new-year": { move: "fall", colors: ["#facc15", "#ec4899", "#22d3ee", "#a78bfa", "#4ade80"], size: [4, 8], shape: "2px" },
    "magh-bihu": { move: "rise", colors: ["#fdba74", "#facc15", "#fb923c"], size: [3, 6], shape: "50%" },
    "republic-day": { move: "fall", colors: ["#ff9933", "#ffffff", "#2f9e44"], size: [7, 12], shape: "80% 10% 80% 10%" },
    holi: { move: "puff", colors: ["#f472b6", "#fde047", "#4ade80", "#22d3ee", "#c084fc", "#fb923c"], size: [34, 80], shape: "50%" },
    "bohag-bihu": { move: "fall", colors: ["#f472b6", "#f9a8d4", "#db2777"], size: [7, 12], shape: "80% 10% 80% 10%" },
    "independence-day": { move: "fall", colors: ["#ff9933", "#ffffff", "#2f9e44"], size: [6, 10], shape: "2px" },
    diwali: { move: "rise", colors: ["#fde68a", "#fbbf24", "#fff7ed"], size: [2, 5], shape: "50%" },
    christmas: { move: "fall", colors: ["#ffffff"], size: [10, 18], shape: "" },
    custom: { move: "fall", colors: ["#a5b4fc", "#93c5fd", "#ffffff"], size: [4, 8], shape: "2px" },
};

/** Snow, petals, embers, powder... drifting inside the nearest positioned parent. */
function Particles({ id, picture, count, travel }: { id: Id; picture?: string; count: number; travel: string }) {
    const { move, colors, size, shape } = PARTICLES[id];
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ "--fest-travel": travel } as CSSProperties}>
            {Array.from({ length: count }, (_, i) => {
                // spread by the golden ratio: looks random, and is the same on every render
                const a = (i * 0.618034) % 1;
                const b = (i * 0.754878) % 1;
                const px = size[0] + (size[1] - size[0]) * b;
                const seconds = (move === "puff" ? 4 : 6) + b * 5;
                const style: CSSProperties = {
                    left: `${a * 100}%`,
                    top: move === "puff" ? `calc(${b * 100}% - ${px / 2}px)` : undefined,
                    width: px,
                    height: px,
                    animationDuration: `${seconds}s`,
                    animationDelay: `${-((i * 0.37) % 1) * seconds}s`,
                };
                const className = `fest-particle fest-${move}`;
                if (picture) {
                    const side = Math.min(Math.max(px * 1.6, 14), 40);
                    return <img key={i} src={pictureUrl(picture)} alt="" className={className} style={{ ...style, width: side, height: "auto" }} />;
                }
                return id === "christmas" ? (
                    <Snowflake key={i} className={cn(className, "text-white/70")} style={style} />
                ) : (
                    <span
                        key={i}
                        className={className}
                        style={{
                            ...style,
                            borderRadius: shape,
                            background: move === "puff" ? `radial-gradient(circle,${colors[i % colors.length]} 0%,transparent 70%)` : colors[i % colors.length],
                            boxShadow: id === "independence-day" || id === "republic-day" ? "0 0 1px rgba(30,42,107,.6)" : undefined,
                        }}
                    />
                );
            })}
        </div>
    );
}

/** Where each rocket bursts, as [left %, top %]: of the page, or of the card's scene, which keeps them off the greeting. */
const PAGE_SHOTS = [[14, 30], [70, 10], [33, 52], [86, 20], [8, 62], [62, 56], [28, 10], [92, 46], [45, 62]];
const CARD_SHOTS = [[13, 32], [87, 36], [34, 72], [70, 70], [24, 24]];
const BURST_COLORS = [
    ["#facc15", "#fb7185", "#fef9c3"],
    ["#22d3ee", "#a78bfa", "#ecfeff"],
    ["#4ade80", "#facc15", "#f0fdf4"],
    ["#f472b6", "#fb923c", "#fdf2f8"],
];

/** Cracker rockets that climb from below, one after another, and burst. */
function Fireworks({ page }: { page?: boolean }) {
    const size = page ? 240 : 96;
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ "--fest-travel": page ? "100vh" : "150px" } as CSSProperties}>
            {(page ? PAGE_SHOTS : CARD_SHOTS).map(([left, top], i) => {
                const timing = { animationDuration: `${2.6 + (i % 3) * 0.4}s`, animationDelay: `${-i * 0.83}s` };
                return (
                    <div key={i} className="absolute" style={{ left: `${left}%`, top: `${top}%` }}>
                        <Rocket className={cn("fest-launch absolute -translate-x-1/2", page ? "h-16" : "h-9")} style={timing} />
                        <Burst
                            colors={BURST_COLORS[i % BURST_COLORS.length]}
                            className="fest-burst absolute"
                            style={{ ...timing, width: size, height: size, left: -size / 2, top: -size / 2 }}
                        />
                    </div>
                );
            })}
        </div>
    );
}

/**
 * Snow, petals, embers or powder across a whole page. For the sign-in page, not for pages people work on.
 * `greet` also lets the New Year fireworks write the greeting, for pages that have room for it.
 */
export function FestivalPageParticles({ greet }: { greet?: boolean }) {
    const festival = useFestival();
    const falling = row(festival, "Falling pieces");
    const fireworks = row(festival, "Fireworks");
    if (!festival || (!falling && !fireworks)) return null;
    return (
        <div className="pointer-events-none fixed inset-0 z-[5] print:hidden">
            {falling && <Particles id={festival.id} picture={falling.picture} count={26} travel="110vh" />}
            {fireworks && <Fireworks page />}
            {/* on New Year one rocket also writes the greeting: between the headline and the form, or in whatever
                room a narrower screen has above the form (none on a short phone, where the words are left out) */}
            {greet && fireworks && festival.id === "new-year" && (
                <SkyWords text={festival.greeting} minSize={16} boxClassName="absolute left-[5vw] top-[24px] h-[max(0px,calc((100vh-720px)/2))] w-[90vw] lg:left-[39%] lg:top-[8%] lg:h-[30%] lg:w-[24%]" />
            )}
        </div>
    );
}

/** The animated scene along the bottom of the sign-in page, behind the form. */
export function FestivalLoginScene() {
    const festival = useFestival();
    if (!festival || !hasStage(festival, "Login scene")) return null;
    return (
        <div className="fest-login-scene pointer-events-none fixed inset-x-0 bottom-0 z-[6] h-[clamp(120px,21vh,170px)] print:hidden">
            <Stage key={festival.key} festival={festival} element="Login scene" wide />
        </div>
    );
}

const TILE = 64;
const HOLI_COLORS = ["#ec4899", "#f59e0b", "#22c55e", "#06b6d4", "#8b5cf6", "#ef4444"];
const BULBS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#ec4899"];

/** One 64x22 piece of the garland. */
const tile = (id: Id, i: number): ReactNode => {
    switch (id) {
        case "custom": // plain pennants
            return (
                <>
                    {["#6366f1", "#3b82f6", "#a5b4fc"].map((c, n) => (
                        <path key={c} d={`M${2 + n * 21} 1h18l-9 17z`} fill={c} />
                    ))}
                    <path d="M0 1h64" stroke="#64748b" strokeWidth="1.500" />
                </>
            );
        case "new-year": // a string of red crackers and gold stars
            return (
                <>
                    <path d="M0 2Q32 10 64 2" fill="none" stroke="#a16207" strokeWidth="1.200" />
                    {[[8, 3.500], [19, 5.200], [45, 5.200], [56, 3.500]].map(([x, y], n) => (
                        <g key={x} transform={`rotate(${n % 2 ? 14 : -14} ${x} ${y})`}>
                            <path d={`M${x} ${y}v3`} stroke="#a16207" />
                            <rect x={x - 2.800} y={y + 3} width="5.600" height="11" rx="1" fill="#dc2626" />
                            <path d={`M${x - 2.800} ${y + 5.500}h5.600M${x - 2.800} ${y + 11.500}h5.600`} stroke="#fde047" strokeWidth="1.300" />
                        </g>
                    ))}
                    <path
                        className="fest-twinkle"
                        d="M32 6.500l2 4.300 4.700.6-3.500 3.200.9 4.700-4.100-2.300-4.100 2.300.9-4.700-3.500-3.200 4.700-.6z"
                        fill="#facc15"
                        style={{ animationDelay: `${-(i % 4) * 0.4}s` }}
                    />
                </>
            );
        case "diwali": // marigolds and mango leaves
            return (
                <>
                    <path d="M0 2Q32 18 64 2" fill="none" stroke="#a16207" strokeWidth="1" />
                    {[[6, 4.500], [15, 7.500], [24, 9.500], [32, 10], [40, 9.500], [49, 7.500], [58, 4.500]].map(([x, y], n) => (
                        <g key={x}>
                            <circle cx={x} cy={y} r="4.300" fill={(n + i) % 2 ? "#f97316" : "#fbbf24"} />
                            <circle cx={x} cy={y} r="1.900" fill={(n + i) % 2 ? "#ea580c" : "#f59e0b"} />
                        </g>
                    ))}
                    <path d="M0 2q5 8 0 16M64 2q-5 8 0 16" fill="#16a34a" />
                    <circle className="fest-twinkle" cx="32" cy="18" r="2.600" fill="#fde047" style={{ animationDelay: `${-(i % 4) * 0.4}s` }} />
                </>
            );
        case "christmas":
            return (
                <>
                    <path d="M0 2Q32 14 64 2" fill="none" stroke="#166534" strokeWidth="1.500" />
                    {[[8, 4.700], [24, 7.700], [40, 7.700], [56, 4.700]].map(([x, y], n) => (
                        <g key={x}>
                            <rect x={x - 1.700} y={y} width="3.400" height="3" fill="#374151" />
                            <path className="fest-twinkle" d={`M${x} ${y + 13}c-5-3.500-4-10 0-10s5 6.500 0 10z`} fill={BULBS[(i * 4 + n) % BULBS.length]} style={{ animationDelay: `${-((i + n) % 4) * 0.4}s` }} />
                        </g>
                    ))}
                </>
            );
        case "holi": { // paint running down from the edge
            const a = 10 + ((i * 5) % 11);
            const b = 9 + ((i * 7) % 10);
            return (
                <path
                    d={`M-6 0H70V4C62 4 60 5 58 ${a}q-4 5-8 0C48 5 46 5 42 5s-6 1-8 ${b - 4}q-4 5-8 0C24 5 20 4 16 5s-3 4-5 ${a - 3}q-3 4-6 0C3 5 0 4-6 4z`}
                    fill={HOLI_COLORS[i % HOLI_COLORS.length]}
                    opacity=".92"
                />
            );
        }
        case "independence-day": // plain saffron, white and green pennants
            return (
                <>
                    {["#ff9933", "#ffffff", "#138808"].map((c, n) => (
                        <path key={c} d={`M${2 + n * 21} 1h18l-9 17z`} fill={c} stroke="#94a3b8" strokeWidth=".6" />
                    ))}
                    <path d="M0 1h64" stroke="#64748b" strokeWidth="1.500" />
                </>
            );
        case "republic-day": // draped bunting, pinned up with rosettes
            return (
                <>
                    <path d="M0 5Q32 19 64 5" fill="none" stroke="#94a3b8" strokeWidth="6" />
                    {["#ff9933", "#ffffff", "#138808"].map((c, n) => (
                        <path key={c} d={`M0 ${1 + n * 4}Q32 ${13 + n * 6} 64 ${1 + n * 4}`} fill="none" stroke={c} strokeWidth="5" />
                    ))}
                    <circle cy="6" r="6" fill="#ff9933" stroke="#94a3b8" strokeWidth=".6" />
                    <circle cy="6" r="4" fill="#ffffff" />
                    <circle cy="6" r="2" fill="#138808" />
                </>
            );
        default: // Bihu: the woven border of a gamosa
            return (
                <>
                    <path d="M0 0h64v14H0z" fill="#fffdf7" />
                    <path d="M0 0h64v2.200H0zM0 11.800h64V14H0z" fill="#be123c" />
                    {[8, 24, 40, 56].map((x) => (
                        <path key={x} d={`M${x} 3l5 4-5 4-5-4zM${x + 8} 5.200l2 1.800-2 1.800-2-1.800z`} fill="#be123c" />
                    ))}
                    {Array.from({ length: 16 }, (_, n) => (
                        <path key={n} d={`M${n * 4 + 2} 14v4.500`} stroke={n % 2 ? "#be123c" : "#e7c9a0"} strokeWidth="1.300" />
                    ))}
                </>
            );
    }
};

/** Lights, marigolds, pennants... strung along an edge. Position it with className; it never blocks clicks. */
export function FestivalGarland({ className }: { className?: string }) {
    const festival = useFestival();
    const garland = row(festival, "Garland");
    if (!festival || !garland) return null;
    const frame = cn("pointer-events-none flex h-[22px] overflow-hidden print:hidden", className);
    if (garland.picture) {
        return (
            <div
                aria-hidden="true"
                className={frame}
                style={{ backgroundImage: `url("${pictureUrl(garland.picture)}")`, backgroundRepeat: "repeat-x", backgroundSize: "auto 100%" }}
            />
        );
    }
    return (
        <div aria-hidden="true" className={frame}>
            {/* enough pieces for a 4K-wide screen */}
            {Array.from({ length: 62 }, (_, i) => (
                <svg key={i} width={TILE} height="22" viewBox="0 0 64 22" className="shrink-0 overflow-visible">
                    {tile(festival.id, i)}
                </svg>
            ))}
        </div>
    );
}

/** A thin accent line that takes the festival's colours; `className` is its ordinary look. */
export function FestivalAccent({ className, base }: { className: string; base: string }) {
    const festival = useFestival();
    const accent = row(festival, "Accent colours") ? festival?.accent : undefined;
    return <div aria-hidden="true" className={cn(className, !accent && base)} style={accent ? { background: accent } : undefined} />;
}

const TOPPER: Record<Id, ReactNode> = {
    "new-year": <PartyHat className="absolute -left-[8%] -top-[26%] w-[56%] -rotate-[22deg]" />,
    custom: <PartyHat className="absolute -left-[8%] -top-[26%] w-[56%] -rotate-[22deg]" />,
    "magh-bihu": <Japi className="absolute -top-[30%] left-[16%] w-[68%]" />,
    "bohag-bihu": <Japi className="absolute -top-[30%] left-[16%] w-[68%]" />,
    christmas: <SantaHat className="absolute -left-[14%] -top-[26%] w-[72%] -rotate-[18deg]" />,
    diwali: <Diya className="absolute -bottom-[12%] -left-[14%] w-[50%]" />,
    "independence-day": <Kite color="#ff9933" className="absolute -left-[16%] -top-[14%] w-[46%] -rotate-12" />,
    "republic-day": <Rosette className="absolute -bottom-[14%] -left-[14%] w-[50%]" />,
    holi: (
        <>
            <Splat color="#ec4899" className="absolute -left-[14%] -top-[12%] w-[44%]" />
            <Splat color="#06b6d4" className="absolute -right-[12%] top-[2%] w-[34%]" />
            <Splat color="#facc15" className="absolute -bottom-[10%] left-0 w-[36%]" />
        </>
    ),
};

/** A ring and a small ornament for a round profile picture. Put it inside the picture's `relative` wrapper. */
export function FestivalAvatarDecor() {
    const festival = useFestival();
    const ornament = row(festival, "Profile picture ornament");
    if (!festival || !ornament) return null;
    return (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 print:hidden">
            <span
                className="absolute -inset-[2px] rounded-full border-2 border-solid"
                style={{ borderColor: festival.ring, filter: "drop-shadow(0 0 1px rgba(0,0,0,.35))" }}
            />
            {ornament.picture ? (
                <img src={pictureUrl(ornament.picture)} alt="" className="absolute -left-[16%] -top-[22%] w-[60%] max-w-none" />
            ) : (
                TOPPER[festival.id]
            )}
        </span>
    );
}

/** The greeting in place of a line of text (`children`), which is what shows on an ordinary day. */
export function FestivalGreeting({ children }: { children: ReactNode }) {
    const festival = useFestival();
    const pill = row(festival, "Login greeting");
    if (!festival || !pill) return <>{children}</>;
    return (
        <p
            className="mx-auto inline-flex items-center gap-2 rounded-full px-3 py-0.5 text-[12px] font-bold shadow-sm"
            style={{ background: festival.background, color: festival.ink }}
        >
            {pill.picture && <img src={pictureUrl(pill.picture)} alt="" className="h-4 w-auto" />}
            {festival.greeting}
            {festival.local.text && <span className={cn("font-semibold opacity-90", festival.local.className)}>{festival.local.text}</span>}
        </p>
    );
}

const hiddenKey = (f: Festival) => `pragati-festival-hidden-${f.key}`;
const wasHidden = (f: Festival) => {
    try {
        return !isPreviewing() && localStorage.getItem(hiddenKey(f)) !== null;
    } catch {
        return false;
    }
};

/** Pauses the card's animations while it is scrolled out of sight, so that they do not slow down the form below. */
const restOffScreen = (card: HTMLElement | null) => {
    if (!card) return;
    const sight = new IntersectionObserver(([entry]) => card.toggleAttribute("data-fest-resting", !entry.isIntersecting));
    sight.observe(card);
    return () => sight.disconnect();
};

/** The greeting card at the top of the home pages and the profile. Closing it keeps it closed for this festival. */
export function FestivalBanner({ name }: { name?: string }) {
    const festival = useFestival();
    const [closed, setClosed] = useState<string | null>(null);
    const card = row(festival, "Greeting card");
    const scene = festival !== null && hasStage(festival, "Card scene");
    if (!festival || (!card && !scene) || closed === hiddenKey(festival) || wasHidden(festival)) return null;

    const falling = row(festival, "Falling pieces");
    const fireworks = row(festival, "Fireworks");
    const skyWords = fireworks && festival.id === "new-year";
    const close = () => {
        setClosed(hiddenKey(festival));
        try {
            if (!isPreviewing()) localStorage.setItem(hiddenKey(festival), "1");
        } catch {
            /* storage blocked: closed until the next page load */
        }
    };

    return (
        <section
            ref={restOffScreen}
            aria-label={festival.greeting}
            className="@container relative mb-3 overflow-hidden rounded-lg border border-black/10 font-sans shadow-sm dark:border-white/10 print:hidden"
            style={{ background: festival.background, color: festival.ink }}
        >
            {falling && <Particles id={festival.id} picture={falling.picture} count={18} travel="190px" />}
            {/* side by side when the card is wide enough, otherwise the scene goes under the words */}
            <div className="relative flex min-h-[92px] flex-col @3xl:flex-row @3xl:items-stretch">
                {card && (
                    <div className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 pr-9 @3xl:pr-2">
                        <div className="shrink-0">
                            {card.picture ? <img src={pictureUrl(card.picture)} alt="" className="h-16 w-auto max-w-[96px] object-contain" /> : HERO[festival.id]}
                        </div>
                        <div className="min-w-0">
                            <p className="flex flex-wrap items-baseline gap-x-3 text-[20px] font-extrabold leading-tight">
                                <span>
                                    {festival.greeting}
                                    {name ? `, ${name}` : ""}!
                                </span>
                                {festival.local.text && (
                                    <span className={cn("text-[15px] font-bold opacity-90", festival.local.className)}>{festival.local.text}</span>
                                )}
                            </p>
                            <p className="mt-1 text-[13px] font-medium opacity-90">{festival.message}</p>
                        </div>
                    </div>
                )}
                {(scene || fireworks) && (
                    <div className={cn("relative h-[150px] w-full shrink-0 self-end", card && "@3xl:w-[58%] @3xl:max-w-[710px]")}>
                        {fireworks && <Fireworks />}
                        {scene && <Stage key={festival.key} festival={festival} element="Card scene" />}
                        {skyWords && <SkyWords text={festival.greeting} maxSize={40} boxClassName="absolute inset-y-1 left-[calc(6%+66px)] right-[150px]" />}
                    </div>
                )}
            </div>
            <button
                type="button"
                onClick={close}
                aria-label="Hide greeting"
                title="Hide"
                className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-md opacity-70 transition-opacity hover:bg-black/10 hover:opacity-100"
            >
                <X className="h-3.5 w-3.5" />
            </button>
        </section>
    );
}
