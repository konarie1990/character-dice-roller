import { X, Trash2 } from 'lucide-react';
import { HERO_MAP, type RollRecord } from '../data/heroes';
import { HeroPortrait } from './HeroPortrait';

interface RollHistoryDrawerProps {
  open: boolean;
  records: RollRecord[];
  onClose: () => void;
  onClear: () => void;
}

export function RollHistoryDrawer({
  open,
  records,
  onClose,
  onClear,
}: RollHistoryDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Roll History"
    >
      <div
        className="w-full max-w-sm h-full bg-[#0F131E] border-l border-white/10 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white leading-none">
              Roll History
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {records.length === 0
                ? 'No throws recorded yet'
                : `${records.length} recent ${records.length === 1 ? 'throw' : 'throws'}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="h-10 px-3 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                aria-label="Clear roll history"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close history"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-2.5">
          {records.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <p className="text-sm font-semibold text-slate-300">
                Ready for your first battle throw
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Pick a hero and roll 2D6 to start logging throws.
              </p>
            </div>
          ) : (
            records.map((rec) => {
              const hero = HERO_MAP[rec.heroId];
              if (!hero) return null;
              const isBoxcars = rec.total === 12;
              const isSnakeEyes = rec.total === 2;
              const timeStr = new Date(rec.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#161C2C] border border-white/8"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <HeroPortrait
                      hero={hero}
                      className="w-10 h-10 rounded-lg border border-white/15"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white truncate">
                        <span>{hero.name}</span>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span style={{ color: hero.accentHex }}>2D6</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400 font-mono-nums truncate">
                        <span>
                          [{rec.values[0]}, {rec.values[1]}]
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{timeStr}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className="font-mono-nums text-2xl font-extrabold leading-none"
                      style={{
                        color: isBoxcars ? '#FACC15' : isSnakeEyes ? '#F87171' : '#FFFFFF',
                      }}
                    >
                      {rec.total}
                    </div>
                    {isBoxcars ? (
                      <div className="mt-0.5 text-[11px] font-bold text-amber-400">
                        Boxcars
                      </div>
                    ) : isSnakeEyes ? (
                      <div className="mt-0.5 text-[11px] font-bold text-rose-400">
                        Snake Eyes
                      </div>
                    ) : rec.isDoubles ? (
                      <div className="mt-0.5 text-[11px] font-bold text-sky-400">
                        Doubles
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
