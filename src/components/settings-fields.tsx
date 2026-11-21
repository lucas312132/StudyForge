import { Field, inputCls } from "./ui";

export type SettingsRow = {
  daily_minutes: number;
  study_days: number[];
  level: string;
  goal: string;
  difficulties: string;
  focus_minutes: number;
  break_minutes: number;
  weekly_goal_minutes: number;
  target_score: number;
};

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Campos compartilhados entre onboarding e configurações. */
export function SettingsFields({ s }: { s: SettingsRow }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Minutos de estudo por dia" hint="O plano nunca agenda mais do que isso.">
        <input name="daily_minutes" type="number" min={15} max={960} step={5} defaultValue={s.daily_minutes} className={inputCls} />
      </Field>
      <Field label="Nível atual de conhecimento">
        <select name="level" defaultValue={s.level} className={inputCls}>
          <option value="iniciante">Iniciante — começando do zero</option>
          <option value="intermediario">Intermediário — já estudei parte do conteúdo</option>
          <option value="avancado">Avançado — revisando para a prova</option>
        </select>
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">Dias disponíveis</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d, i) => (
            <label key={d} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="checkbox" name="study_days" value={i} defaultChecked={s.study_days.includes(i)} className="sr-only" />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Sessão de foco (min)" hint="Ex.: 25/5 (Pomodoro) ou 50/10. Comece curto se preferir.">
        <input name="focus_minutes" type="number" min={5} max={120} defaultValue={s.focus_minutes} className={inputCls} />
      </Field>
      <Field label="Pausa (min)">
        <input name="break_minutes" type="number" min={1} max={60} defaultValue={s.break_minutes} className={inputCls} />
      </Field>
      <Field label="Meta semanal (min)">
        <input name="weekly_goal_minutes" type="number" min={30} max={6000} step={30} defaultValue={s.weekly_goal_minutes} className={inputCls} />
      </Field>
      <Field label="Nota-alvo (%)" hint="Usada nas estimativas dos simulados.">
        <input name="target_score" type="number" min={1} max={100} defaultValue={s.target_score} className={inputCls} />
      </Field>
      <Field label="Objetivo">
        <input name="goal" defaultValue={s.goal} placeholder="Ex.: aprovação dentro das vagas" className={inputCls} />
      </Field>
      <Field label="Principais dificuldades">
        <input name="difficulties" defaultValue={s.difficulties} placeholder="Ex.: Direito Constitucional, raciocínio lógico" className={inputCls} />
      </Field>
    </div>
  );
}
