import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dices,
  FastForward,
  History,
  Music,
  RotateCcw,
  Sparkles,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HEROES, HERO_MAP, type HeroId, type RollRecord } from './data/heroes';
import { soundEngine } from './audio/soundEngine';
import { DiceArena3D, type DiceArena3DHandle } from './three/DiceArena3D';
import { HeroPortrait } from './components/HeroPortrait';
import { RollHistoryDrawer } from './components/RollHistoryDrawer';

type StagePhase = 'READY' | 'CUTSCENE' | 'ARENA_ROLLING' | 'ARENA_RESULT';

const HISTORY_STORAGE_KEY = 'beastforge_dice_2d6_history_v2';
/** Launch the 3D physics toss behind the video this many seconds before the visual cut */
const PRELAUNCH_LEAD_SEC = 0.34;

function loadSavedHistory(): RollRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [heroId, setHeroId] = useState<HeroId>('tiger');
  const [phase, setPhase] = useState<StagePhase>('READY');
  const [resultKey, setResultKey] = useState<number>(0);

  const [lastValues, setLastValues] = useState<[number, number] | null>(null);
  const [history, setHistory] = useState<RollRecord[]>(() => loadSavedHistory());
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [cutsceneEnabled, setCutsceneEnabled] = useState<boolean>(true);

  const [flashKey, setFlashKey] = useState<number>(0);

  const mainStageRef = useRef<HTMLElement | null>(null);
  const arenaRef = useRef<DiceArena3DHandle | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoLayerRef = useRef<HTMLDivElement | null>(null);
  const arenaLayerRef = useRef<HTMLDivElement | null>(null);

  const cutTriggeredRef = useRef<boolean>(false);
  const prelaunchedRef = useRef<boolean>(false);
  const cutMonitorRafRef = useRef<number>(0);
  const cutsceneFallbackTimerRef = useRef<number | null>(null);

  const hero = HERO_MAP[heroId];
  const heroRef = useRef(hero);
  heroRef.current = hero;

  const totalValue = lastValues ? lastValues[0] + lastValues[1] : 0;
  const isBoxcars = phase === 'ARENA_RESULT' && totalValue === 12;
  const isSnakeEyes = phase === 'ARENA_RESULT' && totalValue === 2;
  const isDoubles =
    phase === 'ARENA_RESULT' && lastValues !== null && lastValues[0] === lastValues[1];

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 40)));
    } catch {
      // ignore storage quota issues
    }
  }, [history]);

  const triggerStageShake = useCallback(() => {
    const el = mainStageRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [
        { transform: 'translate3d(0, 0, 0)' },
        { transform: 'translate3d(-6px, 4px, 0)', offset: 0.16 },
        { transform: 'translate3d(6px, -4px, 0)', offset: 0.34 },
        { transform: 'translate3d(-4px, -2px, 0)', offset: 0.54 },
        { transform: 'translate3d(3px, 2px, 0)', offset: 0.74 },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  }, []);

  const stopCutMonitors = useCallback(() => {
    if (cutMonitorRafRef.current) {
      cancelAnimationFrame(cutMonitorRafRef.current);
      cutMonitorRafRef.current = 0;
    }
    if (cutsceneFallbackTimerRef.current !== null) {
      window.clearTimeout(cutsceneFallbackTimerRef.current);
      cutsceneFallbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCutMonitors();
      soundEngine.dispose();
    };
  }, [stopCutMonitors]);

  const ensureAudioStarted = useCallback(
    (targetHero: HeroId = heroId) => {
      if (!audioUnlocked) {
        setAudioUnlocked(true);
        soundEngine.setMusicEnabled(musicOn);
        soundEngine.setSfxEnabled(sfxOn);
        soundEngine.unlockAndStartMusic(targetHero);
      }
    },
    [audioUnlocked, heroId, musicOn, sfxOn]
  );

  // Keep video cleanly framed on pose 0 when returning to READY
  useEffect(() => {
    const vid = videoRef.current;
    if (phase === 'READY') {
      if (videoLayerRef.current) {
        videoLayerRef.current.style.visibility = 'visible';
        videoLayerRef.current.style.opacity = '1';
        videoLayerRef.current.style.pointerEvents = 'auto';
      }
      if (arenaLayerRef.current) {
        arenaLayerRef.current.style.pointerEvents = 'none';
      }
      arenaRef.current?.pauseArena();
      if (vid) {
        vid.pause();
        vid.currentTime = 0.08;
      }
      soundEngine.setMusicDucked(false);
    }
  }, [heroId, phase]);

  /**
   * Synchronous zero-latency cut from the hero video straight into the
   * ALREADY-RUNNING 3D physics arena behind it (zero DOM unmounts!).
   */
  const executeSeamlessCut = useCallback(
    (wasPrelaunched: boolean) => {
      stopCutMonitors();

      const vid = videoRef.current;
      if (vid) vid.pause();

      // Instant direct-DOM layer swap on this exact rAF frame (zero React render lag!)
      if (arenaLayerRef.current) {
        arenaLayerRef.current.style.pointerEvents = 'auto';
      }
      if (videoLayerRef.current) {
        videoLayerRef.current.style.opacity = '0';
        videoLayerRef.current.style.visibility = 'hidden';
        videoLayerRef.current.style.pointerEvents = 'none';
      }

      if (wasPrelaunched) {
        arenaRef.current?.revealCutNow();
      } else {
        arenaRef.current?.launchInstantRoll(heroRef.current);
      }

      soundEngine.setMusicDucked(false);
      soundEngine.playCutImpact();
      triggerStageShake();

      setFlashKey((k) => k + 1);
      setLastValues(null);
      setResultKey((k) => k + 1);
      setPhase('ARENA_ROLLING');
    },
    [stopCutMonitors, triggerStageShake]
  );

  /**
   * 60Hz frame-accurate monitor watching video.currentTime during CUTSCENE:
   * - Waits until seek-to-0 completes so consecutive rolls never trigger prematurely
   * - At (cutAtSec - 0.34s): silently launches the 3D dice behind the video so WebGL is hot!
   * - At cutAtSec: snaps the video away on the exact climax frame while the 3D dice slam into the arena!
   */
  const startCutMonitor = useCallback(() => {
    stopCutMonitors();
    let hasSeenStart = false;

    const monitorTick = () => {
      if (cutTriggeredRef.current) return;
      const vid = videoRef.current;
      if (!vid) return;

      const t = vid.currentTime;
      const targetCut = heroRef.current.cutAtSec;

      if (!hasSeenStart) {
        if (t < targetCut - 1.0) {
          hasSeenStart = true;
        } else {
          cutMonitorRafRef.current = requestAnimationFrame(monitorTick);
          return;
        }
      }

      if (!prelaunchedRef.current && t >= targetCut - PRELAUNCH_LEAD_SEC) {
        prelaunchedRef.current = true;
        arenaRef.current?.prelaunchBehindVideo(heroRef.current);
      }

      if (t >= targetCut || vid.ended) {
        cutTriggeredRef.current = true;
        executeSeamlessCut(prelaunchedRef.current);
        return;
      }

      cutMonitorRafRef.current = requestAnimationFrame(monitorTick);
    };

    cutMonitorRafRef.current = requestAnimationFrame(monitorTick);
  }, [executeSeamlessCut, stopCutMonitors]);

  const startHeroRoll = useCallback(
    (forceSkipCutscene = false) => {
      ensureAudioStarted(heroId);

      if (forceSkipCutscene || !cutsceneEnabled) {
        cutTriggeredRef.current = true;
        prelaunchedRef.current = false;
        executeSeamlessCut(false);
        return;
      }

      cutTriggeredRef.current = false;
      prelaunchedRef.current = false;
      arenaRef.current?.pauseArena();

      // Ensure opaque video layer is cleanly visible on top while cutscene plays
      if (videoLayerRef.current) {
        videoLayerRef.current.style.visibility = 'visible';
        videoLayerRef.current.style.opacity = '1';
        videoLayerRef.current.style.pointerEvents = 'auto';
      }
      if (arenaLayerRef.current) {
        arenaLayerRef.current.style.pointerEvents = 'none';
      }

      setPhase('CUTSCENE');
      soundEngine.setMusicDucked(true);

      const vid = videoRef.current;
      if (!vid) {
        cutTriggeredRef.current = true;
        executeSeamlessCut(false);
        return;
      }

      vid.currentTime = 0;
      vid.muted = !sfxOn;
      vid.playbackRate = 1.0;

      startCutMonitor();

      // Safety fallback in case playback stalls on any browser
      cutsceneFallbackTimerRef.current = window.setTimeout(() => {
        if (!cutTriggeredRef.current) {
          cutTriggeredRef.current = true;
          executeSeamlessCut(prelaunchedRef.current);
        }
      }, 8400);

      const playPromise = vid.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          vid.muted = true;
          vid.play().catch(() => {
            if (!cutTriggeredRef.current) {
              cutTriggeredRef.current = true;
              executeSeamlessCut(false);
            }
          });
        });
      }
    },
    [cutsceneEnabled, ensureAudioStarted, executeSeamlessCut, heroId, sfxOn, startCutMonitor]
  );

  const handleVideoEnded = useCallback(() => {
    if (phase !== 'CUTSCENE' || cutTriggeredRef.current) return;
    cutTriggeredRef.current = true;
    executeSeamlessCut(prelaunchedRef.current);
  }, [executeSeamlessCut, phase]);

  const handleSkipCutscene = useCallback(() => {
    if (cutTriggeredRef.current) return;
    cutTriggeredRef.current = true;
    executeSeamlessCut(prelaunchedRef.current);
  }, [executeSeamlessCut]);

  const handleDiceSettled = useCallback(
    (values: [number, number]) => {
      setLastValues(values);
      setPhase('ARENA_RESULT');

      const sum = values[0] + values[1];
      const doubles = values[0] === values[1];

      if (sum === 12) {
        soundEngine.playResultFanfare('crit');
        triggerStageShake();
      } else if (sum === 2) {
        soundEngine.playResultFanfare('fumble');
      } else {
        soundEngine.playResultFanfare('normal');
      }

      const record: RollRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        heroId,
        values,
        total: sum,
        isDoubles: doubles,
      };
      setHistory((prev) => [record, ...prev].slice(0, 40));
    },
    [heroId, triggerStageShake]
  );

  const handleSelectHero = useCallback(
    (nextId: HeroId) => {
      ensureAudioStarted(nextId);
      setHeroId(nextId);
      soundEngine.setHeroTheme(nextId);
      soundEngine.playHeroSelect(nextId);

      if (phase !== 'READY') {
        stopCutMonitors();
        cutTriggeredRef.current = true;
        arenaRef.current?.pauseArena();
        soundEngine.setMusicDucked(false);
        setPhase('READY');
      }
    },
    [ensureAudioStarted, phase, stopCutMonitors]
  );

  const toggleMusic = useCallback(() => {
    const next = !musicOn;
    setMusicOn(next);
    if (!audioUnlocked) {
      setAudioUnlocked(true);
      soundEngine.setSfxEnabled(sfxOn);
      soundEngine.setMusicEnabled(next);
      if (next) soundEngine.unlockAndStartMusic(heroId);
    } else {
      soundEngine.setMusicEnabled(next);
    }
  }, [audioUnlocked, heroId, musicOn, sfxOn]);

  const toggleSfx = useCallback(() => {
    const next = !sfxOn;
    setSfxOn(next);
    soundEngine.setSfxEnabled(next);
    if (videoRef.current) {
      videoRef.current.muted = !next;
    }
    if (next) {
      ensureAudioStarted();
      soundEngine.playUiTap();
    }
  }, [ensureAudioStarted, sfxOn]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && historyOpen) {
        setHistoryOpen(false);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLButtonElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (phase === 'CUTSCENE') {
          handleSkipCutscene();
        } else if (phase !== 'ARENA_ROLLING') {
          startHeroRoll(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSkipCutscene, historyOpen, phase, startHeroRoll]);

  const isArenaActive = phase === 'ARENA_ROLLING' || phase === 'ARENA_RESULT';

  const ctaTextColor = heroId === 'elephant' ? '#FFFFFF' : '#090B11';
  const ctaBgColor = heroId === 'elephant' ? '#9333EA' : hero.accentHex;

  const resultLabel = isBoxcars
    ? 'Boxcars — Max Roll!'
    : isSnakeEyes
    ? 'Snake Eyes'
    : isDoubles
    ? 'Doubles!'
    : '2D6 Total';

  return (
    <div
      className="h-[100dvh] w-full flex flex-col bg-[#090B11] text-slate-100 overflow-hidden select-none"
      style={
        {
          '--hero-accent': hero.accentHex,
          '--hero-speedline': `${hero.accentHex}24`,
        } as React.CSSProperties
      }
    >
      {/* ==================== TOP BAR (3-Zone Contract, Compact <=10% Mobile) ==================== */}
      <header className="shrink-0 h-12 sm:h-14 px-3 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 bg-[#0D101B] border-b border-white/10 z-30">
        <button
          type="button"
          onClick={() => {
            ensureAudioStarted();
            stopCutMonitors();
            cutTriggeredRef.current = true;
            setPhase('READY');
          }}
          className="font-display italic font-black text-xl sm:text-2xl tracking-wider text-white whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span style={{ color: hero.accentHex }}>BEASTFORGE</span>
          <span>DICE</span>
        </button>

        <nav
          aria-label="Arena audio and cutscene controls"
          className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-semibold text-slate-300"
        >
          <button
            type="button"
            onClick={() => {
              ensureAudioStarted();
              soundEngine.playUiTap();
              setCutsceneEnabled((c) => !c);
            }}
            className="h-10 px-1.5 flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Toggle hero video cutscene before 3D dice throw"
          >
            <FastForward
              className="w-4 h-4 shrink-0"
              style={{ color: cutsceneEnabled ? hero.accentHex : undefined }}
            />
            <span className="hidden md:inline">
              {cutsceneEnabled ? 'Hero Intro On' : 'Instant 3D'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleMusic}
            className="h-10 px-1.5 flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-pressed={musicOn}
            title={`Theme music: ${hero.themeTitle}`}
          >
            <Music
              className="w-4 h-4 shrink-0"
              style={{ color: musicOn ? hero.accentHex : '#64748B' }}
            />
            <span className="hidden sm:inline">
              {musicOn ? (audioUnlocked ? hero.themeTitle : 'Music On') : 'Music Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleSfx}
            className="h-10 px-1.5 flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-pressed={sfxOn}
            title="Toggle sound effects"
          >
            {sfxOn ? (
              <Volume2 className="w-4 h-4 shrink-0" style={{ color: hero.accentHex }} />
            ) : (
              <VolumeX className="w-4 h-4 shrink-0 text-slate-500" />
            )}
            <span className="hidden lg:inline">{sfxOn ? 'SFX On' : 'SFX Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              ensureAudioStarted();
              soundEngine.playUiTap();
              setHistoryOpen(true);
            }}
            className="h-10 px-1.5 flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <History className="w-4 h-4 shrink-0" />
            <span>History</span>
            {history.length > 0 && (
              <span className="font-mono-nums text-slate-400">({history.length})</span>
            )}
          </button>
        </nav>

        <div className="shrink-0">
          {isArenaActive ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiTap();
                setPhase('READY');
              }}
              className="h-9 sm:h-10 px-3 sm:px-4 rounded-lg bg-[#1A2033] hover:bg-[#232B42] border border-white/15 text-xs sm:text-sm font-bold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-4 h-4" />
              <span>Hero</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startHeroRoll(true)}
              className="h-9 sm:h-10 px-3 sm:px-4 rounded-lg bg-[#1A2033] hover:bg-[#232B42] border border-white/15 text-xs sm:text-sm font-bold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Dices className="w-4 h-4" style={{ color: hero.accentHex }} />
              <span className="hidden sm:inline">Quick 3D</span>
              <span className="sm:hidden">3D</span>
            </button>
          )}
        </div>
      </header>

      {/* ==================== MAIN CENTER STAGE (100% Above-The-Fold Viewport) ==================== */}
      <main
        ref={mainStageRef}
        className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#090B11]"
      >
        {/* LAYER 1: Live Pre-Launched 2D6 3D Physics Dice Arena (z-10, always mounted & GPU-warm!) */}
        <div
          ref={arenaLayerRef}
          className="absolute inset-0 z-10"
          style={{
            pointerEvents: isArenaActive ? 'auto' : 'none',
          }}
        >
          <DiceArena3D
            ref={arenaRef}
            hero={hero}
            onSettled={handleDiceSettled}
            onArenaTap={() => {
              if (phase === 'ARENA_RESULT') {
                startHeroRoll(true);
              }
            }}
          />

          {/* Top-left active hero readout in 3D Arena */}
          <div className="pointer-events-none absolute top-3 left-3 sm:top-5 sm:left-6 z-20 flex items-center gap-2.5 bg-[#090B11]/88 border border-white/10 rounded-xl px-3 py-2">
            <HeroPortrait
              hero={hero}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-white/15"
            />
            <div className="leading-tight">
              <div className="font-display italic font-extrabold text-base sm:text-lg tracking-wide text-white leading-none">
                {hero.name}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-400">
                2D6
                <span className="mx-1" aria-hidden="true">·</span>
                <span style={{ color: hero.accentHex }}>{hero.element}</span>
              </div>
            </div>
          </div>

          {phase === 'ARENA_ROLLING' && (
            <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-lg bg-[#090B11]/90 border border-white/15">
              <span
                className="font-display italic font-black text-lg sm:text-xl tracking-wider whitespace-nowrap"
                style={{ color: hero.secondaryHex }}
              >
                ROLLING 2D6...
              </span>
            </div>
          )}

          {phase === 'ARENA_RESULT' && lastValues && (
            <div
              key={`result-${resultKey}`}
              className="animate-slam-in absolute top-3 sm:top-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-auto"
            >
              <div
                className="flex items-center gap-4 sm:gap-6 px-5 sm:px-7 py-2.5 sm:py-3 rounded-2xl bg-[#0D111C]/95 border shadow-2xl"
                style={{
                  borderColor: isBoxcars
                    ? '#FACC15'
                    : isSnakeEyes
                    ? '#F87171'
                    : `${hero.accentHex}88`,
                  boxShadow: `0 12px 40px -8px ${
                    isBoxcars ? '#FACC1555' : `${hero.accentHex}44`
                  }`,
                }}
              >
                <div className="text-center">
                  <div className="text-[11px] font-bold tracking-wide text-slate-400 whitespace-nowrap">
                    {resultLabel}
                  </div>
                  <div
                    className="font-display italic font-black text-4xl sm:text-5xl leading-none font-mono-nums"
                    style={{
                      color: isBoxcars
                        ? '#FACC15'
                        : isSnakeEyes
                        ? '#F87171'
                        : '#FFFFFF',
                    }}
                  >
                    {totalValue}
                  </div>
                </div>

                <div className="h-10 w-px bg-white/12" />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 font-mono-nums text-xs sm:text-sm font-bold text-slate-200">
                    {lastValues.map((val, idx) => (
                      <span
                        key={`${idx}-${val}`}
                        className="inline-flex items-center justify-center min-w-[28px] h-6 px-1.5 rounded bg-[#1A2135] border border-white/12"
                        style={{
                          color:
                            val === 6 ? '#FACC15' : val === 1 ? '#F87171' : '#F8FAFC',
                        }}
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startHeroRoll(true);
                      }}
                      className="h-8 px-3 rounded-lg bg-[#1E263D] hover:bg-[#2A3554] text-xs font-bold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Re-Roll 3D
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startHeroRoll(false);
                      }}
                      className="h-8 px-3 rounded-lg text-xs font-extrabold transition-transform active:scale-95 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      style={{ backgroundColor: ctaBgColor, color: ctaTextColor }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Hero Throw
                    </button>
                  </div>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-slate-400 hidden sm:block">
                Tap arena to re-throw or press Space
              </p>
            </div>
          )}
        </div>

        {/* LAYER 2: Epic Hero Video Showcase & Cutscene Stage (z-20, opaque cover over 3D arena) */}
        <div
          ref={videoLayerRef}
          className="absolute inset-0 z-20 bg-[#090B11]"
          style={{
            opacity: !isArenaActive ? 1 : 0,
            visibility: !isArenaActive ? 'visible' : 'hidden',
            pointerEvents: !isArenaActive ? 'auto' : 'none',
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 45%, ${hero.accentHex}30 0%, ${hero.deepHex} 55%, #090B11 100%)`,
            }}
          />

          {!isArenaActive && (
            <div
              className={`pointer-events-none absolute inset-[-20%] anime-speed-lines animate-speed-spin will-change-transform transition-opacity duration-300 ${
                phase === 'CUTSCENE' ? 'opacity-90' : 'opacity-45'
              }`}
            />
          )}

          <div
            className={`relative w-full h-full flex items-center justify-center overflow-hidden ${
              phase === 'READY' ? 'cursor-pointer' : ''
            }`}
            onClick={() => {
              if (phase === 'READY') startHeroRoll(false);
            }}
          >
            <video
              ref={videoRef}
              key={hero.videoUrl}
              src={hero.videoUrl}
              playsInline
              preload="auto"
              onLoadedData={(e) => {
                if (phase === 'READY') {
                  e.currentTarget.currentTime = 0.08;
                  e.currentTarget.pause();
                }
              }}
              onEnded={handleVideoEnded}
              className={`w-full h-full object-cover sm:object-contain transition-transform duration-300 ${
                phase === 'READY' ? 'animate-hero-breathe' : 'scale-100'
              }`}
            />

            {phase === 'READY' && (
              <>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090B11] via-[#090B11]/25 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-8 flex items-end justify-between gap-4 max-w-[1360px] mx-auto">
                  <div>
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-300">
                      <span style={{ color: hero.accentHex }}>{hero.title}</span>
                      <span aria-hidden="true">·</span>
                      <span>{hero.element}</span>
                      <span aria-hidden="true">·</span>
                      <span>2D6 Battle Throw</span>
                    </div>
                    <h1 className="font-display italic font-black text-4xl sm:text-6xl lg:text-7xl tracking-tight text-white leading-[0.95] text-balance mt-1 drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
                      {hero.name}
                    </h1>
                  </div>

                  <div className="hidden sm:flex flex-col items-end text-right">
                    <span className="text-xs font-semibold text-slate-300">
                      Click hero or press Space to throw 2D6
                    </span>
                  </div>
                </div>
              </>
            )}

            {phase === 'CUTSCENE' && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 border-4"
                  style={{
                    borderColor: `${hero.accentHex}99`,
                    boxShadow: `inset 0 0 60px ${hero.accentHex}55`,
                  }}
                />
                <div className="absolute top-3 right-3 sm:top-5 sm:right-6 z-30">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSkipCutscene();
                    }}
                    className="h-11 px-4 rounded-xl bg-[#090B11]/88 hover:bg-[#131827] border border-white/20 text-xs sm:text-sm font-bold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <FastForward className="w-4 h-4" style={{ color: hero.accentHex }} />
                    Skip to 3D
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* LAYER 3: Translucent Edge-Ring Impact Flash (never obscures the live 3D dice in center!) */}
        {flashKey > 0 && (
          <div
            key={`flash-${flashKey}`}
            className="pointer-events-none absolute inset-0 z-40 animate-impact-flash"
            style={{
              background: `radial-gradient(circle at center, rgba(255,255,255,0.28) 0%, ${hero.secondaryHex}66 42%, ${hero.accentHex}BB 82%, transparent 100%)`,
            }}
          />
        )}
      </main>

      {/* ==================== STREAMLINED 2D6 BOTTOM CONTROL DOCK ==================== */}
      <footer className="shrink-0 z-30 bg-[#101420] border-t border-white/10">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-5">
          <div
            role="radiogroup"
            aria-label="Select Hero Character"
            className="grid grid-cols-5 sm:flex items-center gap-1.5 sm:gap-2.5 shrink-0"
          >
            {HEROES.map((h) => {
              const selected = h.id === heroId;
              return (
                <button
                  key={h.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectHero(h.id)}
                  className={`group relative flex items-center justify-center md:justify-start gap-2.5 p-1.5 md:pr-4 rounded-xl border transition-all duration-150 min-h-[48px] cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
                    selected
                      ? 'bg-[#1B2235] text-white'
                      : 'bg-[#141928] border-white/8 text-slate-400 hover:text-white hover:bg-[#192033]'
                  }`}
                  style={{
                    borderColor: selected ? h.accentHex : undefined,
                    boxShadow: selected ? `0 0 20px -6px ${h.accentHex}88` : undefined,
                  }}
                >
                  <HeroPortrait
                    hero={h}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-white/15"
                  />
                  <div className="hidden md:flex flex-col items-start text-left leading-tight">
                    <span className="font-display italic font-extrabold text-base tracking-wide whitespace-nowrap">
                      {h.name}
                    </span>
                    <span
                      className="text-[11px] font-semibold whitespace-nowrap"
                      style={{ color: selected ? h.accentHex : '#94A3B8' }}
                    >
                      {h.role}
                    </span>
                  </div>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full"
                      style={{ backgroundColor: h.accentHex }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={phase === 'ARENA_ROLLING'}
            onClick={() => {
              if (phase === 'CUTSCENE') {
                handleSkipCutscene();
              } else {
                startHeroRoll(false);
              }
            }}
            className="w-full sm:w-auto h-12 sm:h-13 px-6 sm:px-9 rounded-xl font-display italic font-black text-xl sm:text-2xl tracking-wide transition-transform duration-150 active:scale-95 disabled:opacity-60 flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            style={{
              backgroundColor: ctaBgColor,
              color: ctaTextColor,
              boxShadow: `0 8px 30px -6px ${hero.accentHex}99`,
            }}
          >
            <Dices className="w-6 h-6 shrink-0" />
            <span>
              {phase === 'CUTSCENE'
                ? 'Throw Now'
                : phase === 'ARENA_ROLLING'
                ? 'Rolling...'
                : 'Roll 2D6'}
            </span>
          </button>
        </div>
      </footer>

      <RollHistoryDrawer
        open={historyOpen}
        records={history}
        onClose={() => setHistoryOpen(false)}
        onClear={() => setHistory([])}
      />
    </div>
  );
}
