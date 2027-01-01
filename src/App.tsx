// ======================================

import { PersistentPopups } from "@/components/PersistentPopups";
import { DomainReminder } from "@/components/DomainReminder";
import { YearEndFarewell } from "@/components/YearEndFarewell";
import { FestivalAccent, FestivalAvatarDecor, FestivalBanner, FestivalGarland, FestivalLoginScene, FestivalPageParticles } from "@/components/festival/FestivalDecor";
import { AnnouncementBell } from "@/components/AnnouncementBell";
import { HeaderCalendar } from "@/components/HeaderCalendar";
import { CurrencyRatesButton } from "@/components/CurrencyRatesModal";
import { FRAPPE_BASE_URL, frappeUrl } from "@/utils/frappeUrl";
import {
  FrappeProvider,
  useFrappeAuth,
  useFrappeGetDoc,
} from "frappe-react-sdk";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { AppSidebar } from "@/components/RndSidebar";
import ProfileSwitcher from "@/components/ProfileSwitcher";
import ActingBanner from "@/components/ActingBanner";
import { useActingProfile } from "@/hooks/useActingProfile";
import { requestSwitch } from "@/lib/actingProfile";
import {
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
} from "@/components/ui/sidebar";
import {
  UserIcon,
  SearchIcon,
  MoonIcon,
  SunIcon,
  LogOutIcon,
  UserCircle,
  Sparkles,
  Eye,
} from "lucide-react";
import { GlobalLoader, GlobalLoaderHost } from "@/components/ui/global-loader";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { SWRConfig, useSWRConfig } from "swr";
import { useRef, useEffect, useState } from "react";
import CommandPalette, { useCommandPalette } from "@/components/CommandPalette";
import { safeStorage } from "@/lib/safeStorage";
import { ThemeProvider, useTheme } from "@/components/theme-provider";
import { useFestival } from "@/hooks/useFestival";
import { useEyeComfort, DEFAULT_EYE_LEVEL, DEFAULT_EYE_BORDER } from "@/hooks/useEyeComfort";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * ThemeToggle Component
 * Consistent with the redesigned ghost-button style
 */
function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
    >
      <SunIcon className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
      <MoonIcon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}

/** Eye comfort: softer, warmer colours for the whole app (header, sidebar and every page), with a strength slider. */
function EyeComfortToggle() {
  const [on, setOn, level, setLevel, border, setBorder] = useEyeComfort();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Eye comfort settings"
        title={on ? `Eye comfort: on (${level}%)` : "Eye comfort: off"}
        className={
          "h-8 w-8 flex items-center justify-center rounded-lg border transition-all " +
          (on
            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            : "border-transparent text-[#71717A] hover:text-emerald-600 hover:bg-emerald-500/10")
        }
      >
        <Eye className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Eye comfort"
          className="absolute right-0 top-10 z-[10060] w-64 rounded-xl border border-[#E4E4E7] bg-white p-3 shadow-xl dark:border-[#3F3F46] dark:bg-[#27272A]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-bold text-[#18181B] dark:text-[#F4F4F5]">Eye comfort</p>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() => setOn(!on)}
              className={"relative h-5 w-9 rounded-full transition-colors " + (on ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600")}
            >
              <span className={"absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all " + (on ? "left-[18px]" : "left-0.5")} />
            </button>
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-[#71717A] dark:text-[#A1A1AA]">Warmer, softer colours to reduce glare on long sessions.</p>
          <div className={"mt-3 " + (on ? "" : "pointer-events-none opacity-50")}>
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
              <span>Strength</span>
              <span className="tabular-nums">{level}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
              aria-label="Eye comfort strength"
              className="mt-1 w-full accent-emerald-500"
            />
            <div className="flex justify-between text-[10px] text-[#A1A1AA]"><span>Light</span><span>Strong</span></div>
          </div>
          <div className={"mt-3 " + (on ? "" : "pointer-events-none opacity-50")}>
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
              <span>Border darkness</span>
              <span className="tabular-nums">{border}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={border}
              onChange={(e) => setBorder(Number(e.target.value))}
              aria-label="Card border darkness"
              className="mt-1 w-full accent-emerald-500"
            />
            <div className="flex justify-between text-[10px] text-[#A1A1AA]"><span>Soft</span><span>Dark</span></div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLevel(DEFAULT_EYE_LEVEL);
              setBorder(DEFAULT_EYE_BORDER);
              setOn(true);
            }}
            className="mt-3 w-full rounded-lg border border-[#E4E4E7] py-1.5 text-[12px] font-bold text-[#52525B] transition-colors hover:bg-[#F4F4F5] dark:border-[#3F3F46] dark:text-[#E4E4E7] dark:hover:bg-[#3F3F46]"
          >
            Reset to default
          </button>
        </div>
      )}
    </div>
  );
}

function AppContent() {
  // --- LOGIC PRESERVED EXACTLY AS PROVIDED ---
  const { currentUser, logout } = useFrappeAuth();
  const acting = useActingProfile();
  const location = useLocation();
  const navigate = useNavigate();
  const isPublicPage =
    location.pathname === "/" ||
    location.pathname === "/login" ||
    location.pathname.startsWith("/salary-module/register");
  const festival = useFestival();
  // Where the festival greeting card appears: the page each role lands on, and the profile
  const showFestivalBanner = /^\/(home|pihomepage|profile|[a-z-]+-dashboard)\/?$/.test(location.pathname);
  const {
    isOpen: isCommandPaletteOpen,
    openPalette,
    closePalette,
  } = useCommandPalette();
  const { mutate } = useSWRConfig();

  const previousPathRef = useRef(location.pathname);
  const [isNavigating, setIsNavigating] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const forceServerLogout = async () => {
    const csrfToken = (window as any).csrf_token || "";
    const requests: Array<{ method: "POST" | "GET"; url: string }> = [
      { method: "POST", url: `${FRAPPE_BASE_URL}/api/method/logout` },
      { method: "GET", url: `${FRAPPE_BASE_URL}/api/method/logout` },
    ];
    for (const req of requests) {
      try {
        await fetch(req.url, {
          method: req.method,
          credentials: "include",
          headers:
            req.method === "POST"
              ? {
                  "Content-Type": "application/json",
                  ...(csrfToken ? { "X-Frappe-CSRF-Token": csrfToken } : {}),
                }
              : undefined,
        });
      } catch {
        // best-effort fallback path
      }
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } catch (error) {
      await forceServerLogout();
    } finally {
      await mutate(() => true, undefined, { revalidate: false });
      safeStorage.removeItem("prornd_last_user");
      navigate("/login", { replace: true });
      // Hard reload for a clean slate (fresh Frappe session/socket state) — must use
      // the configured base path, not a bare "/login": under a non-root base (e.g.
      // /dev/), an unprefixed absolute path is outside the SPA's mount point and the
      // backend/proxy won't resolve it to the login page, so this used to silently
      // strand the user instead of logging them out.
      window.location.href = `${import.meta.env.BASE_URL}login`;
      setIsLoggingOut(false);
    }
  };

  useEffect(() => {
    if (previousPathRef.current !== location.pathname) {
      setIsNavigating(true);
      previousPathRef.current = location.pathname;
      const timer = setTimeout(() => {
        setIsNavigating(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [location.pathname]);

  const { data: userData, isLoading: isUserLoading } = useFrappeGetDoc(
    "User",
    currentUser ?? "",
    currentUser ? undefined : null,
  );

  const showGlobalLoader = (!isPublicPage && isNavigating) || isLoggingOut;

  let actualUserData = null;
  if (userData) {
    if (Array.isArray(userData)) {
      actualUserData = userData.find((user: any) => user.name === currentUser);
    } else {
      actualUserData = userData;
    }
  }

  const userImageUrl = actualUserData?.user_image ? frappeUrl(actualUserData.user_image) : null;

  return (
    <div className="App bg-[#FAFAF9] dark:bg-[#18181B] min-h-screen">
      <GlobalLoaderHost />
      <DomainReminder />
      <YearEndFarewell />
      <GlobalLoader isLoading={showGlobalLoader} />

      <SWRConfig
        value={{
          revalidateOnFocus: false,
          revalidateOnReconnect: false,
          refreshInterval: 0,
          shouldRetryOnError: false,
        }}
      >
        <PersistentPopups />
        {isPublicPage ? (
          <>
            <FestivalGarland className="fixed inset-x-0 top-0 z-[60]" />
            <FestivalPageParticles greet={location.pathname === "/" || location.pathname === "/login"} />
            {(location.pathname === "/" || location.pathname === "/login") && <FestivalLoginScene />}
            <Outlet />
          </>
        ) : (
          // Width vars live on the provider: the layout spacer next to the fixed sidebar reads
          // them from here, so they must match the sidebar or it overlaps the content.
          <SidebarProvider
            className="flex min-h-screen bg-[#FAFAF9] dark:bg-[#18181B]"
            style={{ "--sidebar-width": "14.5rem", "--sidebar-width-icon": "4rem" } as React.CSSProperties}
          >
            {currentUser && <AppSidebar />}

            <SidebarInset className="bg-[#FAFAF9] dark:bg-[#18181B] flex flex-col min-h-screen">
              <ActingBanner />
              {/* ── Premium Enterprise Navbar ── */}
              <header className="enterprise-navbar">
                {/* 2px indigo accent line at very top */}
                <FestivalAccent className="h-[2px]" base="bg-gradient-to-r from-[#4A6CF7] via-[#2563EB] to-transparent" />
                <FestivalGarland className="absolute inset-x-0 top-full" />

                <div className="flex h-[3.25rem] items-center justify-between px-5">
                  {/* Left: Sidebar toggle + divider */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <SidebarTrigger className="h-8 w-8 flex items-center justify-center text-[#71717A] hover:text-[#D97757] hover:bg-[#D97757]/10 dark:text-[#71717A] dark:hover:text-[#E88B6A] dark:hover:bg-[#D97757]/10 transition-all rounded-lg border border-transparent hover:border-[#D97757]/20" />
                    <div className="hidden md:block h-5 w-px bg-[#E4E4E7] dark:bg-[#3F3F46]" />
                    {/* App name chip on small screens */}
                    <div className="flex md:hidden items-center gap-1.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#D97757]">
                        ProRnD
                      </span>
                      <span className="text-[10px] text-[#A1A1AA] font-medium">
                        · IIT Guwahati
                      </span>
                    </div>
                  </div>

                  {/* Center: Institutional Branding */}
                  <div className="hidden lg:flex flex-col items-center justify-center gap-0.5 px-6 flex-shrink-0">
                    <div className="flex items-center gap-3">
                      <span className="assamese-text navbar-brand-multilang">
                        ভাৰতীয় প্ৰযুক্তিবিদ্যা প্ৰতিষ্ঠান গুৱাহাটী
                      </span>
                      <span className="navbar-brand-divider" />
                      <span className="hindi-text navbar-brand-multilang">
                        भारतीय प्रौद्योगिकी संस्थान गुवाहाटी
                      </span>
                    </div>
                    <span className="english-text navbar-brand-english">
                      Indian Institute of Technology Guwahati
                    </span>
                  </div>

                  {/* Right: Search + Theme + Profile */}
                  <div className="flex items-center justify-end gap-2.5 flex-1">
                    {currentUser && (
                      <>
                        {/* Premium Search trigger */}
                        <button
                          onClick={openPalette}
                          className="hidden items-center gap-2.5 w-44 xl:w-56 px-3 py-1.5 text-[#71717A] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#A1A1AA] bg-[#F4F4F5] hover:bg-white dark:bg-[#27272A]/60 dark:hover:bg-[#27272A] border border-[#E4E4E7] dark:border-[#3F3F46] hover:border-[#D4D4D8] dark:hover:border-[#52525B] rounded-lg transition-all shadow-sm"
                          title="Search (⌘K)"
                        >
                          <SearchIcon className="h-3.5 w-3.5 flex-shrink-0" />
                          <span className="flex-1 text-left text-[12px] font-medium">
                            Search...
                          </span>
                          <kbd className="hidden xl:inline-flex items-center h-4 px-1.5 font-mono text-[9px] font-semibold bg-white dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded text-[#A1A1AA]">
                            ⌘K
                          </kbd>
                        </button>

                        {/* Announcements (Announcement Pragati) */}
                        <AnnouncementBell user={currentUser} />

                        {/* Calendar, for every signed-in user */}
                        <HeaderCalendar />

                        {/* Currency rates (role-gated) */}
                        <CurrencyRatesButton user={currentUser} />

                        {/* What's New */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              onClick={() => navigate("/whats-new")}
                              className="h-8 w-8 flex items-center justify-center text-[#71717A] hover:text-[#D97757] hover:bg-[#D97757]/10 dark:text-[#71717A] dark:hover:text-[#E88B6A] dark:hover:bg-[#D97757]/10 transition-all rounded-lg border border-transparent hover:border-[#D97757]/20"
                            >
                              <Sparkles className="h-4 w-4" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>What's New</TooltipContent>
                        </Tooltip>

                        {/* Eye comfort + theme toggles */}
                        <EyeComfortToggle />
                        <ThemeToggle />

                        {/* Switched-account indicator: whose account (roles) this session is acting as */}
                        {acting.isActing && (
                          <div className="flex max-w-[16rem] items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300">
                            <span className="truncate" title={(acting.active?.roles ?? []).join(", ")}>
                              Acting as {acting.active?.delegator_name || acting.active?.delegator || "delegated account"}
                            </span>
                            <button
                              onClick={() => requestSwitch("self")}
                              className="shrink-0 rounded bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-amber-600"
                            >
                              Switch back
                            </button>
                          </div>
                        )}

                        {/* Divider */}
                        <div className="h-5 w-px bg-[#E4E4E7] dark:bg-[#3F3F46]" />

                        {/* Profile avatar + dropdown */}
                        {isUserLoading ? (
                          <div className="h-8 w-8 rounded-full bg-[#E4E4E7] animate-pulse dark:bg-[#3F3F46]" />
                        ) : (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button className="group flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-lg hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] border border-transparent hover:border-[#E4E4E7] dark:hover:border-[#3F3F46] transition-all focus:outline-none">
                                <div className="relative flex-shrink-0">
                                  {userImageUrl ? (
                                    <img
                                      src={userImageUrl}
                                      alt="User"
                                      className="h-7 w-7 rounded-full object-cover border-2 border-[#E4E4E7] dark:border-[#3F3F46] shadow-sm group-hover:border-[#4A6CF7]/40 transition-colors"
                                      onError={(e) => {
                                        const target =
                                          e.target as HTMLImageElement;
                                        target.onerror = null;
                                        target.src =
                                          "https://placehold.co/36x36/E4E4E7/3F3F46?text=U";
                                      }}
                                    />
                                  ) : (
                                    <div className="h-7 w-7 rounded-full bg-gradient-to-br from-[#4A6CF7] to-[#2563EB] flex items-center justify-center border-2 border-[#E4E4E7] dark:border-[#3F3F46] shadow-sm">
                                      <UserIcon className="h-3.5 w-3.5 text-white" />
                                    </div>
                                  )}
                                  <FestivalAvatarDecor />
                                  {/* Online dot */}
                                  <span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ${acting.isActing ? "bg-amber-500" : "bg-emerald-500"} border-[1.5px] border-[#FAFAF9] dark:border-[#18181B]`} />
                                </div>
                                <div className="hidden xl:block text-left">
                                  <p className="text-[12px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] leading-none">
                                    {actualUserData?.full_name?.split(" ")[0] ||
                                      "User"}
                                  </p>
                                </div>
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-64 mt-2 shadow-xl border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] rounded-xl overflow-hidden p-0"
                            >
                              {/* Header panel */}
                              <div className="bg-gradient-to-br from-[#EEF2FF] to-[#F5F3FF] dark:from-[#27272A] dark:to-[#1F1F24] px-4 py-3.5 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                                <div className="flex items-center gap-3">
                                  {userImageUrl ? (
                                    <img
                                      src={userImageUrl}
                                      alt=""
                                      className="h-9 w-9 rounded-full object-cover border-2 border-white/80 shadow-sm"
                                    />
                                  ) : (
                                    <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#4A6CF7] to-[#2563EB] flex items-center justify-center shadow-sm">
                                      <UserIcon className="h-4 w-4 text-white" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-[#18181B] dark:text-[#E4E4E7] truncate leading-none mb-0.5">
                                      {actualUserData?.full_name || "User"}
                                    </p>
                                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate font-medium">
                                      {currentUser}
                                    </p>
                                    {acting.isActing && (
                                      <p className="text-[11px] font-semibold text-amber-600 truncate">
                                        Acting as {(acting.active?.roles ?? []).join(", ")}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <ProfileSwitcher />
                              {/* Menu items */}
                              <div className="p-1.5">
                                <DropdownMenuItem
                                  onClick={() => navigate("/profile")}
                                  className="cursor-pointer py-2 px-3 rounded-lg text-[13px] font-medium text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#F4F4F5] dark:hover:bg-[#3F3F46] focus:bg-[#F4F4F5] dark:focus:bg-[#3F3F46] gap-2.5"
                                >
                                  <UserCircle className="h-4 w-4 text-[#71717A] dark:text-[#A1A1AA]" />
                                  <span>My Profile</span>
                                </DropdownMenuItem>
                              </div>
                              <div className="border-t border-[#F4F4F5] dark:border-[#3F3F46] p-1.5">
                                <DropdownMenuItem
                                  onClick={handleLogout}
                                  className="cursor-pointer py-2 px-3 rounded-lg text-[13px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 focus:bg-red-50 dark:focus:bg-red-950/30 gap-2.5"
                                >
                                  <LogOutIcon className="h-4 w-4" />
                                  <span>Sign out</span>
                                </DropdownMenuItem>
                              </div>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </header>

              {/* Main Content Area */}
              <main className={`flex-1 px-5 py-3 lg:px-7 lg:py-4${festival?.elements.Garland ? " !pt-7" : ""}`}>
                <div className="mx-auto w-full max-w-[1600px]">
                  {currentUser && showFestivalBanner && (
                    <FestivalBanner name={actualUserData?.full_name?.split(" ")[0]} />
                  )}
                  <Outlet />
                </div>
              </main>

              {/* Command Palette Component */}
              <CommandPalette
                isOpen={isCommandPaletteOpen}
                onClose={closePalette}
              />
            </SidebarInset>
          </SidebarProvider>
        )}
      </SWRConfig>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
      <FrappeProvider url={FRAPPE_BASE_URL} siteName="prornd.local" enableSocket={false}>
        <AppContent />
      </FrappeProvider>
    </ThemeProvider>
  );
}

export default App;
