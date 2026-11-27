import { Badge, Skeleton } from "../../components/ui/ui";
import { useAuth } from "../../context/useAuth";
import { date, inputDate, number, today } from "../../lib/format";
import { useFetch } from "../../lib/useFetch";
import { aboutDx, animalCount, batchKg, dxText, herdText, linkedAnimals, shareOf, tag, vaccineText } from "./herd";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** The "Cow name / tag" column: a group and how many animals it covered, one animal, or the tag numbers. */
export const HerdCell = ({ record, label }) => {
  if (record.herdGroup) {
    return (
      <span className="block">
        <span className="font-medium text-slate-800">{label("herdGroups", record.herdGroup)}</span>
        <span className="block text-xs text-slate-500">{plural(animalCount(record), "animal", "animals")}</span>
      </span>
    );
  }
  const animals = linkedAnimals(record);
  if (animals.length <= 1) return tag(animals[0]);
  return <span className="block min-w-[8rem] max-w-xs" title={animals.map(tag).join("\n")}>{animals.map((a) => a.tagNumber).join(", ")}</span>;
};

/** The DX column: the disease and its details; a check, deworming or dipping also says which it was. */
export const DxCell = ({ record, label }) => {
  const dx = dxText(record, label);
  const type = label("healthRecordTypes", record.recordType);
  if (aboutDx(record)) return dx;
  return (
    <span className="block">
      <span className="text-slate-800">{dx || type}</span>
      {dx && <span className="block text-xs text-slate-500">{type}</span>}
    </span>
  );
};

/** Above the vaccinations: those due within 30 days or overdue, for animals not vaccinated again since. */
export const VaccinationsDue = () => {
  const { label } = useAuth();
  const { data, loading } = useFetch("/livestock/vaccinations-due", { days: 30 });
  if (loading && !data) return <Skeleton className="h-16 w-full" />;
  const rows = data || [];
  const day = today();
  return (
    <section aria-labelledby="vaccinations-due" className="border-y border-slate-200 py-3">
      <h2 id="vaccinations-due" className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Next vaccinations: due within 30 days</h2>
      {rows.length ? (
        <ul className="mt-1 divide-y divide-slate-100">
          {rows.map((r) => {
            const next = inputDate(r.nextDueDate);
            const overdue = next < day;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="font-medium text-slate-900">{vaccineText(r, label)}</span>
                <span className="min-w-0 text-slate-600">
                  {herdText(r, label)}
                  {r.herdGroup && <span className="text-slate-500"> ({plural(r.animalsDue, "animal", "animals")} due)</span>}
                </span>
                <span className="ml-auto whitespace-nowrap tabular-nums text-slate-700">{date(r.nextDueDate)}</span>
                <Badge tone={overdue ? "red" : "amber"}>{overdue ? "Overdue" : next === day ? "Due today" : "Due soon"}</Badge>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-slate-600">None due in the next 30 days.</p>
      )}
    </section>
  );
};

/** A formulation as the farm writes it down: each ingredient, its kg in a batch and its share of the mix. */
export const FormulationSheet = ({ formulation, label }) => {
  const total = batchKg(formulation.ingredients);
  const facts = [
    ["For", label("herdGroups", formulation.herdGroup)],
    ["Feeding rate", formulation.feedingRate || "Not recorded"],
    ["Given", formulation._count?.feedings ? `${number(formulation._count.feedings)} ${formulation._count.feedings === 1 ? "time" : "times"}` : "Not yet"],
  ];
  return (
    <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,28rem)_1fr]">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-300 text-left text-xs font-semibold text-slate-500">
          <tr><th className="py-1.5 pr-3">Ingredient</th><th className="py-1.5 pr-3 text-right">Kg in a batch</th><th className="py-1.5 text-right">Of the mix</th></tr>
        </thead>
        <tbody>
          {formulation.ingredients.map((line) => (
            <tr key={line.id || line.ingredient} className="border-b border-slate-200">
              <td className="py-1.5 pr-3 text-slate-800">{line.ingredient}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{number(line.quantity)}</td>
              <td className="py-1.5 text-right tabular-nums">{shareOf(line.quantity, total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-semibold text-slate-900">
          <tr><td className="py-1.5 pr-3">Total</td><td className="py-1.5 pr-3 text-right tabular-nums">{number(total)}</td><td className="py-1.5 text-right tabular-nums">100%</td></tr>
        </tfoot>
      </table>
      <dl className="space-y-2 text-sm">
        {facts.map(([term, value]) => (
          <div key={term}><dt className="text-xs font-medium text-slate-500">{term}</dt><dd className="text-slate-800">{value}</dd></div>
        ))}
        {formulation.notes && <div><dt className="text-xs font-medium text-slate-500">Notes</dt><dd className="whitespace-pre-line text-slate-800">{formulation.notes}</dd></div>}
      </dl>
    </div>
  );
};
