import { Pause, Play, Plus, RotateCcw, Trash2, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { FocusSession, StudyTask, Subject } from '../types/study';

export type TimerMode = 'focus' | 'shortBreak' | 'longBreak';

interface PomodoroViewProps {
  mode: TimerMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  selectedSubjectId: string;
  selectedTaskId: string;
  sessionNote: string;
  soundEnabled: boolean;
  subjects: Subject[];
  tasks: StudyTask[];
  sessions: FocusSession[];
  onSwitchMode: (mode: TimerMode) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onCompleteEarly: () => void;
  onChangeSubject: (id: string) => void;
  onChangeTask: (id: string) => void;
  onChangeNote: (note: string) => void;
  onToggleSound: () => void;
  onLogManualSession: (subjectId: string, minutes: number, note?: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

export function formatMmSs(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PomodoroView({
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  selectedSubjectId,
  selectedTaskId,
  sessionNote,
  soundEnabled,
  subjects,
  tasks,
  sessions,
  onSwitchMode,
  onToggleRun,
  onReset,
  onCompleteEarly,
  onChangeSubject,
  onChangeTask,
  onChangeNote,
  onToggleSound,
  onLogManualSession,
  onDeleteSession,
}: PomodoroViewProps) {
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualMinutes, setManualMinutes] = useState('30');
  const [manualSubject, setManualSubject] = useState(selectedSubjectId || subjects[0]?.id || '');
  const [manualNote, setManualNote] = useState('');

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const pendingTasks = tasks.filter((t) => !t.completed);
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = parseInt(manualMinutes, 10);
    if (Number.isNaN(mins) || mins <= 0) return;
    onLogManualSession(manualSubject || subjects[0]?.id || '', mins, manualNote);
    setManualNote('');
    setShowManualForm(false);
  };

  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Timer Main Card */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col items-center">
          <div className="w-full flex items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onSwitchMode('focus')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'focus'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Foco
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode('shortBreak')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'shortBreak'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Pausa curta
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode('longBreak')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'longBreak'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Pausa longa
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
              title={soundEnabled ? 'Som ativado' : 'Som desativado'}
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          </div>

          {/* Circular Progress + Tabular Clock */}
          <div className="relative flex items-center justify-center my-4">
            <svg className="h-64 w-64 -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
              <circle
                cx="120"
                cy="120"
                r={radius}
                fill="none"
                strokeWidth="6"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="120"
                cy="120"
                r={radius}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-500 ${
                  mode === 'focus'
                    ? 'stroke-blue-600 dark:stroke-blue-500'
                    : 'stroke-emerald-600 dark:stroke-emerald-500'
                }`}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {mode === 'focus' ? 'Sessão de foco' : mode === 'shortBreak' ? 'Pausa curta' : 'Pausa longa'}
              </span>
              <span className="font-mono text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatMmSs(secondsLeft)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-[160px] truncate">
                {subjectMap.get(selectedSubjectId)?.name ?? 'Estudo geral'}
              </span>
            </div>
          </div>

          {/* Timer Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={onToggleRun}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isRunning ? 'Pausar' : 'Iniciar'}</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reiniciar</span>
            </button>

            {mode === 'focus' && secondsLeft < totalSeconds && (
              <button
                type="button"
                onClick={onCompleteEarly}
                className="px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg transition-colors whitespace-nowrap"
              >
                Concluir e registrar
              </button>
            )}
          </div>
        </section>

        {/* Context Binding Panel */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Contexto da sessão
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Associe o bloco de estudo a uma matéria para acompanhar suas horas reais.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Matéria
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => onChangeSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Tarefa vinculada (opcional)
              </label>
              <select
                value={selectedTaskId}
                onChange={(e) => onChangeTask(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">Nenhuma tarefa específica</option>
                {pendingTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Objetivo deste bloco
              </label>
              <input
                type="text"
                value={sessionNote}
                onChange={(e) => onChangeNote(e.target.value)}
                placeholder="Ex: Resolver exercícios 1 a 10"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowManualForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Registrar tempo estudado manualmente</span>
            </button>

            {showManualForm && (
              <form onSubmit={handleManualSubmit} className="mt-4 space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Matéria</label>
                    <select
                      value={manualSubject}
                      onChange={(e) => setManualSubject(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Duração (min)</label>
                    <input
                      type="number"
                      min={1}
                      max={480}
                      required
                      value={manualMinutes}
                      onChange={(e) => setManualMinutes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Observação opcional"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    Salvar registro
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>

      {/* Study Session History Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Histórico de sessões ({sessions.length})
          </h3>
        </div>

        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            Nenhuma sessão registrada ainda. Conclua um ciclo do timer ou registre um bloco manualmente.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Data</th>
                  <th className="py-2.5 px-4">Matéria</th>
                  <th className="py-2.5 px-4">Observação</th>
                  <th className="py-2.5 px-4 text-right">Duração</th>
                  <th className="py-2.5 pl-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {sessions.slice(0, 15).map((sess) => {
                  const subj = subjectMap.get(sess.subjectId);
                  const dateLabel = new Date(sess.completedAt).toLocaleDateString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <tr key={sess.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {dateLabel}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {subj?.name ?? 'Geral'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                        {sess.note || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {sess.minutes} min
                      </td>
                      <td className="py-2.5 pl-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteSession(sess.id)}
                          aria-label="Excluir registro de sessão"
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
