import { Bell, Calendar, Loader2, Mail, Moon, X } from 'lucide-react';
import { InactivityAlertConfig, InactivityStatus } from '../utils/gamification';

export type InactivityModalMode = 'enable_auto' | 'dispatch_now' | null;

interface InactivityAlertModalProps {
  mode: InactivityModalMode;
  config: InactivityAlertConfig;
  status: InactivityStatus;
  isSubmitting: boolean;
  errorMessage: string | null;
  onToggleEmailOptIn?: (enabled: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function InactivityAlertModal({
  mode,
  config,
  status,
  isSubmitting,
  errorMessage,
  onToggleEmailOptIn,
  onConfirm,
  onCancel,
}: InactivityAlertModalProps) {
  if (!mode) return null;

  const isAutoEnable = mode === 'enable_auto';
  const eventTitle = 'Caderno · Bloco preventivo fora do plantão (15 min ou 5 flashcards)';
  const restStartH = config.restStartHour ?? config.shiftEndHour;
  const restEndH = config.restEndHour ?? 14;
  const emailOptIn = config.emailOptIn === true;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inactivity-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h3
              id="inactivity-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isAutoEnable
                ? 'Ativar lembretes preventivos no Google Calendar'
                : 'Agendar lembrete preventivo no Google Calendar'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Escala 12x36 ({String(config.shiftStartHour).padStart(2, '0')}h–
              {String(config.shiftEndHour).padStart(2, '0')}h · descanso{' '}
              {String(restStartH).padStart(2, '0')}h–{String(restEndH).padStart(2, '0')}h) ·
              Tolerância de {config.thresholdHours}h
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Fechar janela de confirmação"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isAutoEnable
              ? 'Ao confirmar, o agendamento preventivo será ativado respeitando seu plantão, janela de descanso e dias de folga. Nenhum e-mail é enviado sem consentimento explícito.'
              : 'Revise abaixo o bloco preventivo que será criado no seu Google Calendar na próxima janela real de energia:'}
          </p>

          <div className="space-y-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Evento no Google Calendar
                </div>
                <div className="text-slate-700 dark:text-slate-300">{eventTitle}</div>
                <div className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Janela real ({status.recommendedSlot.energy}): {status.recommendedSlot.label}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700/70 pt-3 flex items-start gap-3">
              <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Notificações configuradas
                </div>
                <div className="text-slate-700 dark:text-slate-300">
                  {emailOptIn
                    ? 'Aviso popup 30 min antes + e-mail do Google Calendar 60 min antes (opt-in ativo)'
                    : 'Apenas aviso popup 30 min antes (sem envio de e-mail)'}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  Meta sugerida: {status.quickGoal.headline}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700/70 pt-3 flex items-start gap-3">
              <Moon className="h-4 w-4 text-slate-600 dark:text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 text-xs text-slate-600 dark:text-slate-400">
                Estado atual da escala: {status.shiftStatusLabel}
              </div>
            </div>
          </div>

          {onToggleEmailOptIn && (
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <input
                type="checkbox"
                checked={emailOptIn}
                onChange={(e) => onToggleEmailOptIn(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold inline-flex items-center gap-1 text-slate-900 dark:text-slate-100">
                  <Mail className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span>Incluir lembrete por e-mail do Google Calendar (opt-in explícito)</span>
                </span>
                <br />
                Desmarcado por padrão. Nenhum e-mail é enviado sem você autorizar aqui.
              </span>
            </label>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5"
            >
              {errorMessage}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>
              {isAutoEnable
                ? 'Confirmar e agendar no Calendar'
                : 'Agendar bloco preventivo agora'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
