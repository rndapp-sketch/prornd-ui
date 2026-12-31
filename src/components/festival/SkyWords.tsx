import { useEffect, useRef } from "react";

/**
 * A cracker rocket that climbs, bursts and leaves the given words written in the sky, again and again.
 * Fills its parent; the words are centred in (and sized to) the element that `boxClassName` places inside it.
 */

/** Seconds into a round at which the rocket bursts, the words are complete, they fall apart, and they are gone. */
const BURST = 0.9;
const WRITTEN = 2.1;
const FALL = 5.6;
const GONE = 7;
const ROUND = 7.4;

const PALETTES = [
    ["#facc15", "#fb923c", "#fef9c3"],
    ["#f472b6", "#c084fc", "#fdf2f8"],
    ["#22d3ee", "#4ade80", "#ecfeff"],
];

type Spark = { x: number; y: number; bendX: number; bendY: number; color: number; seed: number };
/** `area` is where the word pictures are drawn: left, top, width, height. */
type Layout = { width: number; height: number; x: number; y: number; size: number; sparks: Spark[]; area: [number, number, number, number]; words: HTMLCanvasElement[] };

/** The words shared out over a number of lines so that the widest line is as narrow as it can be. */
const balance = (words: string[], lines: number, wide: (line: string) => number): string[] => {
    if (lines === 1) return [words.join(" ")];
    let best: string[] = [];
    let widest = Infinity;
    for (let i = 1; i <= words.length - lines + 1; i++) {
        const split = [words.slice(0, i).join(" "), ...balance(words.slice(i), lines - 1, wide)];
        const width = Math.max(...split.map(wide));
        if (width < widest) [best, widest] = [split, width];
    }
    return best;
};

/**
 * The ways of breaking the text into lines, the best looking first: a year at the end ("Happy New Year 2027")
 * gets a line of its own, or else shares one line with everything.
 */
const arrangements = (text: string, wide: (line: string) => number) => {
    const [, head, year] = /^(.*\S)\s+(\d{4})$/.exec(text.trim()) ?? [];
    const words = (head ?? text).trim().split(/\s+/);
    const options = [1, 2, 3, 4].filter((n) => n <= words.length).map((n) => [...balance(words, n, wide), ...(year ? [year] : [])]);
    return year ? [...options, [text]] : options;
};

/** A spare canvas; what is drawn on it is placed as on the big one, of which it covers the part from (left, top). */
const context = (width: number, height: number, ratio: number, left = 0, top = 0) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const ctx = canvas.getContext("2d", { willReadFrequently: ratio === 1 });
    ctx?.scale(ratio, ratio);
    ctx?.translate(-left, -top);
    return ctx;
};

/** Sizes the words to the box, draws them once per palette and notes where their sparks have to land. */
const layOut = (text: string, canvas: HTMLCanvasElement, box: HTMLElement, family: string, [minSize, maxSize]: [number, number], ratio: number): Layout | null => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const measure = context(1, 1, 1);
    if (!measure || !width || !height) return null;
    const font = (size: number) => `800 ${size}px ${family}`;
    measure.font = font(100);
    // remembered, because evening out a long greeting asks for the same lines many times
    const widths = new Map<string, number>();
    const wide = (line: string) => widths.get(line) ?? widths.set(line, measure.measureText(line).width / 100).get(line)!;
    // a later arrangement has to allow clearly larger letters to be chosen
    const [lines, size] = arrangements(text, wide)
        .map((option) => {
            const widest = Math.max(...option.map(wide));
            return [option, Math.floor(Math.min(maxSize, (box.clientWidth * 0.94) / widest, (box.clientHeight * 0.9) / (option.length * 1.12)))] as const;
        })
        .reduce((best, next) => (next[1] > best[1] * 1.25 ? next : best));
    if (size < minSize) return null;

    const x = box.offsetLeft + box.clientWidth / 2;
    const y = box.offsetTop + box.clientHeight / 2;
    const write = (ctx: CanvasRenderingContext2D, stroke: boolean) => {
        ctx.font = font(size);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        lines.forEach((line, i) => {
            const at = y + (i - (lines.length - 1) / 2) * size * 1.12;
            if (stroke) ctx.strokeText(line, x, at);
            ctx.fillText(line, x, at);
        });
    };

    // only the words and their glow need spare canvases, which keeps them small on a full-screen page
    const textWidth = Math.max(...lines.map(wide)) * size;
    const textHeight = lines.length * size * 1.12;
    const area: Layout["area"] = [Math.floor(x - textWidth / 2 - size), Math.floor(y - textHeight / 2 - size), Math.ceil(textWidth + size * 2), Math.ceil(textHeight + size * 2)];
    const [left, top, across, down] = area;

    // where the letters are, sampled from a plain copy of the words
    const plain = context(across, down, 1, left, top);
    if (!plain) return null;
    write(plain, false);
    const pixels = plain.getImageData(0, 0, plain.canvas.width, plain.canvas.height).data;
    let step = Math.max(2, Math.round(size / 15));
    let points: [number, number][];
    do {
        points = [];
        for (let py = 0; py < plain.canvas.height; py += step)
            for (let px = 0; px < plain.canvas.width; px += step)
                if (pixels[(py * plain.canvas.width + px) * 4 + 3] > 128) points.push([px + left, py + top]);
        step += 1;
    } while (points.length > 900);

    const reach = Math.min(Math.max(box.clientWidth, box.clientHeight), height * 1.6);
    const sparks = points.map(([px, py], i) => {
        const angle = i * 2.39996; // the golden angle: an even ball of sparks
        const far = reach * (0.35 + ((i * 0.618034) % 1) * 0.55);
        return { x: px, y: py, bendX: x + Math.cos(angle) * far, bendY: y + Math.sin(angle) * far, color: i % 3, seed: (i * 0.754878) % 1 };
    });

    // the finished words, with a dark edge so that they read on a bright sky as well as on the night card
    const words = PALETTES.map(([main, second, light]) => {
        const ctx = context(across, down, ratio, left, top)!;
        const paint = ctx.createLinearGradient(0, y - textHeight / 2, 0, y + textHeight / 2);
        paint.addColorStop(0, light);
        paint.addColorStop(0.55, main);
        paint.addColorStop(1, second);
        ctx.fillStyle = paint;
        ctx.strokeStyle = "rgba(23,20,70,.92)";
        ctx.lineWidth = Math.max(3, size * 0.16);
        ctx.shadowColor = "rgba(10,12,40,.75)";
        ctx.shadowBlur = size * 0.4 * ratio;
        write(ctx, true);
        ctx.shadowColor = main;
        ctx.shadowBlur = size * 0.25 * ratio;
        write(ctx, false);
        return ctx.canvas;
    });

    return { width, height, x, y, size, sparks, area, words };
};

const draw = (ctx: CanvasRenderingContext2D, layout: Layout, time: number) => {
    const { width, height, x, y, size, sparks, area, words } = layout;
    const t = time % ROUND;
    const round = Math.floor(time / ROUND) % PALETTES.length;
    const colors = PALETTES[round];
    const grain = Math.max(1, size / 30);
    ctx.clearRect(0, 0, width, height);
    if (t >= GONE) return;

    if (t < BURST) {
        // the rocket and the trail behind it
        const climbed = 1 - (1 - t / BURST) ** 2;
        const top = height - (height - y) * climbed;
        for (let i = 0; i < 14; i++) {
            ctx.globalAlpha = 1 - i / 14;
            ctx.fillStyle = colors[i ? i % 2 : 2];
            ctx.beginPath();
            ctx.arc(x + Math.sin(t * 40 + i) * (i / 6), top + i * 5, grain * (3 - i / 6), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
    }

    const forming = Math.min(1, (t - BURST) / (WRITTEN - BURST));
    const eased = 1 - (1 - forming) ** 3;
    const falling = Math.max(0, (t - FALL) / (GONE - FALL));

    // the flash of the burst
    const flash = 1 - (t - BURST) / 0.3;
    if (flash > 0) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 2.4);
        glow.addColorStop(0, `rgba(255,251,235,${flash})`);
        glow.addColorStop(1, "rgba(255,251,235,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - size * 2.4, y - size * 2.4, size * 4.8, size * 4.8);
    }

    ctx.globalAlpha = Math.min(1, Math.max(0, (forming - 0.6) / 0.4)) * Math.max(0, 1 - falling * 1.6);
    if (ctx.globalAlpha > 0) ctx.drawImage(words[round], ...area);

    // sparks: out from the burst and into the letters, a few twinkling there, then all drifting down
    colors.forEach((color, c) => {
        ctx.beginPath();
        for (const s of sparks) {
            if (s.color !== c) continue;
            let px = s.x;
            let py = s.y;
            let r = grain * (0.8 + s.seed);
            if (forming < 1) {
                const rest = 1 - eased;
                px = rest * rest * x + 2 * rest * eased * s.bendX + eased * eased * s.x;
                py = rest * rest * y + 2 * rest * eased * s.bendY + eased * eased * s.y;
            } else if (falling) {
                px += (s.seed - 0.5) * size * falling;
                py += falling * falling * size * (0.7 + s.seed);
                r *= 1 - falling * 0.6;
            } else {
                const twinkle = Math.sin(t * 7 + s.seed * 40);
                if (s.seed > 0.22 || twinkle < 0.2) continue;
                r = grain * twinkle * 1.7;
            }
            ctx.moveTo(px + r, py);
            ctx.arc(px, py, r, 0, Math.PI * 2);
        }
        ctx.globalAlpha = 1 - falling;
        ctx.fillStyle = color;
        ctx.fill();
    });
    ctx.globalAlpha = 1;
};

/** `minSize`: with less room than this needs, the words are left out rather than written too small to read. */
export function SkyWords({ text, boxClassName, minSize = 9, maxSize = 56 }: { text: string; boxClassName: string; minSize?: number; maxSize?: number }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const boxRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const box = boxRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !box || !ctx) return;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)");
        const family = getComputedStyle(canvas).fontFamily;
        let layout: Layout | null = null;
        let frame = 0;
        let visible = true;
        let began = 0;

        const tick = (now: number) => {
            began ||= now;
            if (layout) draw(ctx, layout, (now - began) / 1000);
            frame = requestAnimationFrame(tick);
        };
        const run = () => {
            cancelAnimationFrame(frame);
            if (!layout || !visible) return;
            if (!still.matches) {
                frame = requestAnimationFrame(tick);
                return;
            }
            ctx.clearRect(0, 0, layout.width, layout.height);
            ctx.drawImage(layout.words[0], ...layout.area);
        };
        const rebuild = () => {
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(canvas.clientWidth * ratio);
            canvas.height = Math.round(canvas.clientHeight * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            layout = layOut(text, canvas, box, family, [minSize, maxSize], ratio);
            run();
        };

        rebuild();
        // again once the app's font has arrived, so that the sparks land on its letters
        let gone = false;
        document.fonts?.load(`800 40px ${family}`, text).then(() => !gone && rebuild(), () => {});
        document.fonts?.addEventListener("loadingdone", rebuild);
        const sizes = new ResizeObserver(rebuild);
        sizes.observe(canvas);
        sizes.observe(box);
        const sight = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            run();
        });
        sight.observe(canvas);
        still.addEventListener("change", run);
        return () => {
            gone = true;
            cancelAnimationFrame(frame);
            sizes.disconnect();
            sight.disconnect();
            still.removeEventListener("change", run);
            document.fonts?.removeEventListener("loadingdone", rebuild);
        };
    }, [text, minSize, maxSize]);

    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
            <div ref={boxRef} className={boxClassName} />
        </div>
    );
}
