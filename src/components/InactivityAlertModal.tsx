import { Bell, Calendar, Loader2, Moon, X } from 'lucide-react';
import { InactivityAlertConfig, InactivityStatus } from '../utils/gamification';

export type InactivityModalMode = 'enable_auto' | 'dispatch_now' | null;

interface InactivityAlertModalProps {
  mode: InactivityModalMode;
  config: InactivityAlertConfig;
  status: InactivityStatus;
  isSubmitting: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function InactivityAlertModal({
  mode,
  config,
  status,
  isSubmitting,
  errorMessage,
  onConfirm,
  onCancel,
}: InactivityAlertModalProps) {
  if (!mode) return null;

  const isAutoEnable = mode === 'enable_auto';
  const eventTitle = 'Caderno · Bloco preventivo fora do plantão (15 min ou 5 flashcards)';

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
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Rotina noturna 12x36 ({String(config.shiftStartHour).padStart(2, '0')}h às{' '}
              {String(config.shiftEndHour).padStart(2, '0')}h) · Tolerância de{' '}
              {config.thresholdHours}h sem estudo
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Fechar janela de confirmação"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isAutoEnable
              ? 'Ao confirmar, o monitoramento será ativado e já agendaremos o próximo bloco preventivo fora do seu plantão no Google Calendar. Assim o próprio Google Calendar envia notificações no celular e por e-mail mesmo com o app fechado.'
              : 'Revise abaixo o bloco preventivo que será criado no seu Google Calendar fora do horário de plantão 12x36:'}
          </p>

          <div className="space-y-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Evento no Google Calendar
                </div>
                <div className="text-slate-600 dark:text-slate-300">{eventTitle}</div>
                <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Janela livre fora do plantão 19h–7h: {status.recommendedSlot.label}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700/70 pt-3 flex items-start gap-3">
              <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Notificações nativas do Google Calendar
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  Aviso push/popup 30 min antes + aviso nativo por e-mail do Calendar 60 min antes
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Meta sugerida: {status.quickGoal.headline}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700/70 pt-3 flex items-start gap-3">
              <Moon className="h-4 w-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
              <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                Estado atual da escala: {status.shiftStatusLabel}
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
