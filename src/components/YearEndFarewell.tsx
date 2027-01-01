import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Power } from "lucide-react";
import { getFarewell, isFarewellPreview, type Farewell as FarewellText } from "@/lib/festivals";
import { pictureUrl, startFestivalConfig, subscribeFestivalConfig } from "@/lib/festivalConfig";

const seenKey = (key: string) => `pragati-farewell-seen-${key}`;

const hasSeen = (key: string) => {
    try {
        return !isFarewellPreview() && localStorage.getItem(seenKey(key)) !== null;
    } catch {
        return false;
    }
};

/** "shut down your computer" stands out, wherever the message is edited. */
const emphasise = (text: string) =>
    text.split(/(shut down your computer)/i).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** A Radix dialog, so that it sits above any dialog or side panel the page already has open. */
function Farewell({ farewell, onClose }: { farewell: FarewellText; onClose: () => void }) {
    const { year, heading, paragraphs, popup } = farewell;
    const panel = useRef<HTMLDivElement>(null);
    // what was being worked in when the message arrived, to hand the keyboard back to it
    const [before] = useState(() => document.activeElement as HTMLElement | null);
    return (
        <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm">
                    <Dialog.Content
                        ref={panel}
                        aria-describedby={undefined}
                        // not the button: a space or Enter already being typed at 5 pm must not close this unread
                        onOpenAutoFocus={(e) => {
                            e.preventDefault();
                            panel.current?.focus();
                        }}
                        onCloseAutoFocus={(e) => {
                            e.preventDefault();
                            before?.focus();
                        }}
                        onInteractOutside={(e) => e.preventDefault()}
                        className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-2xl outline-none dark:border-[#3F3F46] dark:bg-[#27272A]"
                    >
                        <div className="bg-gradient-to-br from-[#4A6CF7] via-[#7C6CFF] to-[#D97757] px-6 py-5 text-white">
                            <p className="text-[12px] font-bold uppercase tracking-widest opacity-90">Last working day of {year - 1}</p>
                            <Dialog.Title className="mt-1 text-[24px] font-extrabold leading-tight !text-white">{heading}</Dialog.Title>
                        </div>
                        <div className="space-y-3 px-6 py-5 text-[14px] leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
                            {popup?.picture && <img src={pictureUrl(popup.picture)} alt="" className="mx-auto max-h-40 w-auto max-w-full object-contain" />}
                            {paragraphs.map((text, i) => (
                                <p key={i} className={i === paragraphs.length - 1 ? "font-semibold" : undefined}>
                                    {emphasise(text)}
                                </p>
                            ))}
                            <button
                                type="button"
                                onClick={onClose}
                                className="!mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#4A6CF7] py-2.5 text-[14px] font-bold text-white transition-colors hover:bg-[#2563EB]"
                            >
                                <Power className="h-4 w-4" />
                                Got it, wrapping up
                            </button>
                        </div>
                    </Dialog.Content>
                </Dialog.Overlay>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/**
 * The year-end message at 17:00 on the last working day. Once read it shrinks to a small badge, which
 * goes at midnight on 31 December. Mounted once, in App. Renders nothing the rest of the year.
 */
export function YearEndFarewell() {
    const [farewell, setFarewell] = useState(() => getFarewell());
    const [open, setOpen] = useState(false);
    const key = farewell?.key;
    const hasPopup = Boolean(farewell?.popup);

    useEffect(() => {
        const check = () => {
            const next = getFarewell();
            setFarewell((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        };
        startFestivalConfig();
        const unsubscribe = subscribeFestivalConfig(check);
        check();
        const timer = setInterval(check, 5000);
        document.addEventListener("visibilitychange", check);
        return () => {
            unsubscribe();
            clearInterval(timer);
            document.removeEventListener("visibilitychange", check);
        };
    }, []);

    useEffect(() => {
        setOpen(key !== undefined && hasPopup && !hasSeen(key));
    }, [key, hasPopup]);

    const dismiss = useCallback(() => {
        setOpen(false);
        try {
            if (key && !isFarewellPreview()) localStorage.setItem(seenKey(key), "1");
        } catch {
            /* storage blocked: it will simply show again next time */
        }
    }, [key]);

    // read in another tab: close it here too
    useEffect(() => {
        if (!open || !key) return;
        const onStorage = (e: StorageEvent) => e.key === seenKey(key) && e.newValue && setOpen(false);
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, [open, key]);

    if (!farewell) return null;
    const { badge } = farewell;

    return createPortal(
        // pointer-events-auto: stays clickable even while a page's own modal dialog is open
        <div className="pointer-events-auto">
            {open ? (
                <Farewell farewell={farewell} onClose={dismiss} />
            ) : (
                badge && (
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        // so that an open side panel does not take this for a click outside it, and close
                        onPointerDown={(e) => e.stopPropagation()}
                        disabled={!hasPopup}
                        className="fixed bottom-3 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#4A6CF7] via-[#7C6CFF] to-[#D97757] px-4 py-1.5 text-[12px] font-bold text-white shadow-lg transition-transform enabled:hover:scale-105 print:hidden"
                    >
                        {badge.picture ? (
                            <img src={pictureUrl(badge.picture)} alt="" className="h-4 w-auto" />
                        ) : (
                            <Power className="h-3.5 w-3.5" />
                        )}
                        Wrap up and shut down your PC
                    </button>
                )
            )}
        </div>,
        document.body
    );
}
