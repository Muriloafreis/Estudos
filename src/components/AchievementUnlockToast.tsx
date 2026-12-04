import { ArrowRight, Trophy, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AchievementItem } from '../utils/gamification';
import { AchievementIcon } from './AchievementIcon';

interface AchievementUnlockToastProps {
  queue: AchievementItem[];
  onDismissCurrent: () => void;
  onViewGamification: () => void;
}

export function AchievementUnlockToast({
  queue,
  onDismissCurrent,
  onViewGamification,
}: AchievementUnlockToastProps) {
  const [hovered, setHovered] = useState(false);
  const current = queue[0];

  useEffect(() => {
    if (!current || hovered) return;
    const timer = window.setTimeout(() => {
      onDismissCurrent();
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [current, hovered, onDismissCurrent]);

  if (!current) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Conquista desbloqueada: ${current.title}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed bottom-5 right-5 z-50 w-[min(calc(100vw-2.5rem),26rem)] animate-trophy-enter"
    >
      <div className="bg-slate-900 dark:bg-slate-950 text-slate-100 border border-amber-500/50 dark:border-amber-400/40 rounded-xl shadow-2xl overflow-hidden">
        {/* Top subtle metallic highlight bar */}
        <div className="h-1 w-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500" />

        <div className="p-4 flex items-start gap-3.5">
          {/* Animated Game Trophy Emblem */}
          <div className="relative shrink-0 animate-trophy-badge">
            <div className="h-12 w-12 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400">
              <AchievementIcon iconKey={current.iconKey} className="h-6 w-6" />
            </div>
            <div
              className="absolute -bottom-1 -right-1 h-5 w-5 rounded-md bg-amber-400 text-slate-950 flex items-center justify-center shadow-sm"
              aria-hidden="true"
            >
              <Trophy className="h-3 w-3" />
            </div>
          </div>

          {/* Achievement Copy & XP Bonus */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-amber-400">
                <span>Conquista desbloqueada</span>
                {queue.length > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      +{queue.length - 1} na fila
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={onDismissCurrent}
                aria-label="Fechar alerta de conquista"
                className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-slate-100 rounded-md transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3 className="mt-0.5 font-display text-sm font-semibold text-white leading-snug">
              {current.title}
            </h3>

            <p className="mt-1 text-xs text-slate-300 leading-relaxed">
              {current.description}
            </p>

            <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-3">
              <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                +{current.xpBonus} XP ganho
              </span>

              <button
                type="button"
                onClick={() => {
                  onDismissCurrent();
                  onViewGamification();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Ver conquistas</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
