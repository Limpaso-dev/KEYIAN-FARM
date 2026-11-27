import { Fragment, useEffect, useId, useRef, useState } from "react";
import { CircleAlert, FileText, Paperclip, Plus, Search, Trash2, X } from "lucide-react";
import { useAuth } from "../../context/useAuth";
import { errorMessage } from "../../lib/api";
import { cx } from "../../lib/cx";
import { fileSize } from "../../lib/format";
import { showError } from "../../lib/toast";
import { fetchCached } from "../../lib/useFetch";
import { Alert, Button, FieldWrap, Input, Kbd, Modal, Select, Spinner, Textarea } from "../ui/ui";

// Field definition:
//   { name, label, type, required, options | ref, span (2: full width, "third"), help, placeholder,
//     showIf(values), readOnly, step, min, columns (items), fixedRows, totals(rows) (items), accept and maxBytes (file) }
// required, readOnly and help may be functions of the form's values; optionFilter(option, values, meta) narrows a list;
// onSelect(row, values, meta) returns other values to set when the field changes.
// type: text | email | tel | number | date | month | textarea | select |
//       checkbox | items | display | note (render(values): a line of context across the form, not a field) |
//       file (a file from the device, read here: { name, size, data } with data in base64;
//             one already saved is { name, size, existing: true }; null when there is none) |
//       multiselect (several records from `ref`, as a list of ids; typedKey(row) is what a typed
//             word must equal to choose it, such as a tag number; knownRows(values) are rows
//             already chosen that the list may not hold, such as an animal sold since)
// options: name of a server option list (string) or [{ value, label }]
// ref: { path, params, label(row), filter(row), hint(row, label) } - options from records

/** Whether a field must be filled in, given what else is on the form. */
const isRequired = (field, values) => (typeof field.required === "function" ? Boolean(field.required(values || {})) : Boolean(field.required));
/** Whether a field is shown but cannot be changed, given what else is on the form. */
const isReadOnly = (field, values) => (typeof field.readOnly === "function" ? Boolean(field.readOnly(values || {})) : Boolean(field.readOnly));
const helpOf = (field, values) => (typeof field.help === "function" ? field.help(values || {}) : field.help);

/** Options for a field: from the server option lists or another endpoint. */
const useOptions = (field, values) => {
  const { meta } = useAuth();
  const [refOptions, setRefOptions] = useState(null);
  const ref = field.ref;
  const refKey = ref ? `${ref.path}|${JSON.stringify(ref.params || {})}` : "";

  useEffect(() => {
    if (!ref) return undefined;
    let current = true;
    fetchCached(ref.path, ref.params)
      .then((rows) => {
        if (!current) return;
        const list = (rows || []).filter((row) => (ref.filter ? ref.filter(row) : true));
        setRefOptions(list.map((row) => ({ value: row.id, label: ref.label(row), row })));
      })
      .catch(() => current && setRefOptions([]));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey]);

  if (ref) return refOptions;
  if (typeof field.options === "string") {
    const list = meta?.[field.options] || [];
    return field.optionFilter ? list.filter((option) => field.optionFilter(option, values || {}, meta)) : list;
  }
  return field.options || [];
};

const INVALID = "border-rose-400 hover:border-rose-500 focus:border-rose-500 focus:ring-rose-500/10";

/** Picks a file, checks its type and size, and reads it for sending with the form. */
const FileInput = ({ field, value, onChange, id, invalid, disabled, describedBy }) => {
  const input = useRef(null);
  const [problem, setProblem] = useState("");
  const pdfOnly = field.accept === "application/pdf";
  const choose = () => input.current?.click();
  const pick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (pdfOnly && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return setProblem(`${file.name} is not a PDF. Choose a PDF file.`);
    if (field.maxBytes && file.size > field.maxBytes) return setProblem(`${file.name} is ${fileSize(file.size)}; the most is ${fileSize(field.maxBytes)}.`);
    const reader = new FileReader();
    reader.onload = () => {
      setProblem("");
      onChange({ name: file.name, size: file.size, data: String(reader.result).split(",")[1] || "" });
    };
    reader.onerror = () => setProblem(`${file.name} could not be read. Try again.`);
    reader.readAsDataURL(file);
    return undefined;
  };
  return (
    <div>
      <input ref={input} id={id} type="file" accept={field.accept} className="sr-only" onChange={pick} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      {value ? (
        <div className={cx("flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-white px-3 py-2 text-sm", invalid ? "border-rose-400" : "border-slate-200")}>
          <FileText size={16} className="shrink-0 text-primary-700" aria-hidden />
          <span className="min-w-0 flex-1 break-all font-medium text-slate-800">{value.name}</span>
          {value.size > 0 && <span className="text-xs tabular-nums text-slate-500">{fileSize(value.size)}</span>}
          {!disabled && (
            <span className="flex gap-3">
              <button type="button" onClick={choose} className="text-xs font-medium text-primary-700 hover:underline">Replace</button>
              <button type="button" onClick={() => { setProblem(""); onChange(null); }} className="text-xs font-medium text-rose-700 hover:underline">Remove</button>
            </span>
          )}
        </div>
      ) : (
        <button type="button" onClick={choose} disabled={disabled} className={cx("flex min-h-10 w-full items-center gap-2 rounded-lg border border-dashed bg-white px-3 py-2 text-left text-sm font-medium text-slate-600 transition hover:border-primary-400 hover:text-primary-800 disabled:cursor-not-allowed disabled:opacity-60", invalid ? "border-rose-400" : "border-slate-300")}>
          <Paperclip size={16} className="shrink-0" aria-hidden />
          {field.placeholder || "Choose a file"}
        </button>
      )}
      {problem && <p className="mt-1 text-xs font-medium text-rose-700" role="alert">{problem}</p>}
    </div>
  );
};

/**
 * Several records chosen from a list, such as the animals on a health record:
 * those chosen show as chips; the box narrows the list below to tick more.
 * Typing several tag numbers (914, 1013 1016) and pressing Enter chooses
 * them all, and names any not found.
 */
const MultiSelect = ({ field, loaded, value, onChange, id, invalid, describedBy, disabled, values }) => {
  const { label: optionLabel } = useAuth();
  const [term, setTerm] = useState("");
  const [note, setNote] = useState("");
  const chosen = Array.isArray(value) ? value : [];
  if (loaded === null) return <Input id={id} tall disabled placeholder="Loading..." />;

  // Rows already chosen that the list leaves out (an animal sold since) still show by name.
  const extra = (field.knownRows?.(values) || []).filter((row) => !loaded.some((o) => o.value === row.id));
  // In number order, so tag 914 comes before 1013.
  const options = [...loaded, ...extra.map((row) => ({ value: row.id, label: field.ref.label(row), row }))]
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const byValue = new Map(options.map((o) => [o.value, o]));
  const needle = term.trim().toLowerCase();
  const shown = needle && !/[\s,;]/.test(term.trim()) ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  const typedKey = (o) => String(field.typedKey ? field.typedKey(o.row) : o.label).toLowerCase();

  const toggle = (optionValue) => onChange(chosen.includes(optionValue) ? chosen.filter((v) => v !== optionValue) : [...chosen, optionValue]);
  const addTyped = () => {
    const words = term.split(/[\s,;]+/).filter(Boolean);
    if (!words.length) return;
    const found = [];
    const missing = [];
    for (const word of words) {
      const option = options.find((o) => typedKey(o) === word.toLowerCase());
      if (option) found.push(option.value);
      else missing.push(word);
    }
    // A single word that is not a whole tag: the one entry it narrows the list to.
    if (words.length === 1 && !found.length && shown.length === 1) {
      found.push(shown[0].value);
      missing.length = 0;
    }
    if (found.length) onChange([...new Set([...chosen, ...found])]);
    setNote(missing.length ? `Not in the list: ${missing.join(", ")}` : "");
    setTerm(missing.join(" "));
  };

  return (
    <div className={cx("overflow-hidden rounded-lg border bg-white", invalid ? "border-rose-400" : "border-slate-300", disabled && "opacity-60")}>
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 border-b border-slate-100 px-2.5 py-2" aria-label={`${field.label}: chosen`}>
          {chosen.map((v) => {
            const text = byValue.get(v)?.label || "Not in the list";
            return (
              <li key={v} className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-primary-900 ring-1 ring-inset ring-primary-200">
                {text}
                <button type="button" disabled={disabled} aria-label={`Remove ${text}`} onClick={() => toggle(v)} className="rounded-full p-0.5 text-primary-700 transition hover:bg-primary-100 hover:text-primary-900"><X size={12} aria-hidden /></button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="relative border-b border-slate-100 p-2">
        <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input
          id={id}
          type="search"
          value={term}
          disabled={disabled}
          placeholder={field.placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cx("pl-8", invalid && INVALID)}
          onChange={(e) => { setTerm(e.target.value); setNote(""); }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
            e.preventDefault();
            addTyped();
          }}
        />
      </div>
      <ul className="scrollbar-thin max-h-56 overflow-y-auto py-1" aria-label={`${field.label}: list`}>
        {shown.map((o) => (
          <li key={o.value}>
            <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm transition hover:bg-slate-50">
              <input type="checkbox" checked={chosen.includes(o.value)} disabled={disabled} onChange={() => toggle(o.value)} className="h-4 w-4 shrink-0 rounded border-slate-300 accent-primary-700" />
              <span className="min-w-0 truncate font-medium text-slate-800">{o.label}</span>
              {field.ref.hint && <span className="ml-auto shrink-0 text-xs text-slate-500">{field.ref.hint(o.row, optionLabel)}</span>}
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-2 text-sm text-slate-500">{needle ? "No match" : "Nothing to choose from"}</li>}
      </ul>
      <p className="border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-500" aria-live="polite">
        {chosen.length} chosen{note && <span className="font-medium text-amber-800"> · {note}</span>}
      </p>
    </div>
  );
};

const Control = ({ field, value, onChange, id, invalid, values }) => {
  const options = useOptions(field, values);
  const common = {
    id,
    name: field.name,
    required: isRequired(field, values),
    disabled: isReadOnly(field, values),
    placeholder: field.placeholder,
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? `${id}-error` : helpOf(field, values) ? `${id}-help` : undefined,
    className: cx(invalid && INVALID),
    tall: true,
  };
  switch (field.type) {
    case "textarea":
      return <Textarea {...common} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "select":
      if (options === null) return <Select {...common} options={[]} placeholder="Loading..." disabled />;
      return <Select {...common} options={options} placeholder={field.placeholder || "Select..."} value={value ?? ""} onChange={(e) => onChange(e.target.value, options.find((o) => String(o.value) === e.target.value)?.row)} />;
    case "checkbox":
      return (
        <label className={cx("flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition", value ? "border-primary-300 bg-primary-50/60 text-slate-900" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300", isReadOnly(field, values) && "cursor-not-allowed opacity-60")}>
          <input type="checkbox" id={id} checked={Boolean(value)} disabled={isReadOnly(field, values)} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 rounded border-slate-300 accent-primary-700" />
          <span className="font-medium">{field.checkboxLabel || field.label}</span>
        </label>
      );
    case "display":
      return <div className="flex min-h-10 items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800">{field.render ? field.render(value) : value}</div>;
    case "file":
      return <FileInput field={field} value={value} onChange={onChange} id={id} invalid={invalid} disabled={common.disabled} describedBy={common["aria-describedby"]} />;
    case "multiselect":
      return <MultiSelect field={field} loaded={options} value={value} onChange={onChange} id={id} invalid={invalid} disabled={common.disabled} describedBy={common["aria-describedby"]} values={values} />;
    default:
      return (
        <Input
          {...common}
          type={field.type || "text"}
          step={field.type === "number" ? field.step || "any" : undefined}
          min={field.type === "number" ? field.min ?? 0 : undefined}
          max={field.type === "number" ? field.max : undefined}
          inputMode={field.type === "number" ? "decimal" : undefined}
          className={cx(common.className, field.type === "number" && "tabular-nums")}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
};

/**
 * Table editor for line items. With `search` ({ label, placeholder, noun,
 * numeric?, match(row, term), exact?(row, term), empty?(term) }) a box above the table
 * narrows the lines shown. Enter in the box goes to the first line's entry and
 * Enter in an entry comes back to the box, so a long list can be filled one
 * line at a time from the keyboard. Lines out of sight keep what was typed.
 * A column marked `full` (a purpose, a note) takes a line of its own under
 * each row, across the table, with its label beside it.
 */
const ItemsField = ({ field, value, onChange, invalid }) => {
  const rows = Array.isArray(value) ? value : [];
  const search = field.search;
  const [term, setTerm] = useState("");
  const box = useRef(null);
  const table = useRef(null);
  const needle = term.trim().toLowerCase();
  const inline = field.columns.filter((c) => !c.full);
  const below = field.columns.filter((c) => c.full);
  const span = inline.length + (field.fixedRows ? 0 : 1);
  const entry = inline.find((c) => c.type !== "display" && !c.readOnly);
  const lines = rows.map((row, index) => ({ row, index }));
  const shown = search && needle
    ? lines.filter(({ row }) => search.match(row, needle)).sort((a, b) => Number(Boolean(search.exact?.(b.row, needle))) - Number(Boolean(search.exact?.(a.row, needle))))
    : lines;
  const entered = entry ? rows.filter((row) => !isEmpty(row[entry.name])).length : 0;
  const toFirstLine = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const input = shown[0] && entry && table.current?.querySelector(`[id="${field.name}-${shown[0].index}-${entry.name}"]`);
    input?.focus();
    input?.select?.();
  };
  const backToSearch = (event) => {
    if (!search || event.key !== "Enter" || event.ctrlKey || event.metaKey || event.target.tagName !== "INPUT") return;
    event.preventDefault();
    box.current?.focus();
    box.current?.select();
  };
  const blank = () => Object.fromEntries(field.columns.map((c) => [c.name, c.default ?? ""]));
  const update = (index, name, next, row) => {
    const copy = rows.map((r) => ({ ...r }));
    copy[index][name] = next;
    const column = field.columns.find((c) => c.name === name);
    if (column?.onSelect && row) Object.assign(copy[index], column.onSelect(row, copy[index]));
    onChange(copy);
  };
  const total = field.total ? rows.reduce((sum, row) => sum + (Number(field.total(row)) || 0), 0) : null;
  // totals(rows): a total under several columns, { [column]: text }, such as the kg and the share of a batch.
  const totals = field.totals && rows.length ? field.totals(rows) : null;
  return (
    <div className={cx("overflow-hidden rounded-lg border bg-white", invalid ? "border-rose-400" : "border-slate-200")}>
      {search && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-slate-50/70 px-3 py-2">
          <label className="relative min-w-0 flex-1 sm:max-w-xs">
            <span className="sr-only">{search.label}</span>
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input ref={box} type="search" inputMode={search.numeric ? "numeric" : undefined} value={term} onChange={(e) => setTerm(search.numeric ? e.target.value.replace(/\D/g, "") : e.target.value)} onKeyDown={toFirstLine} placeholder={search.placeholder} className={cx("pl-8", search.numeric && "tabular-nums")} />
          </label>
          <p className="text-xs text-slate-500" aria-live="polite">
            {needle ? `${shown.length} of ${rows.length} shown` : `${rows.length} ${search.noun || "lines"}`}{entered ? ` · ${entered} entered` : ""}
          </p>
          {needle && (
            <button type="button" onClick={() => { setTerm(""); box.current?.focus(); }} className="text-xs font-medium text-primary-700 hover:underline">Show all</button>
          )}
        </div>
      )}
      <div className="scrollbar-thin overflow-x-auto">
        <table ref={table} className="w-full min-w-[520px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500">
            <tr>
              {inline.map((c) => <th key={c.name} className="px-3 py-2" style={{ width: c.width }}>{c.label}{c.required && <span className="text-rose-600">*</span>}</th>)}
              {!field.fixedRows && <th className="w-10" />}
            </tr>
          </thead>
          <tbody onKeyDown={backToSearch}>
            {shown.map(({ row, index }) => (
              <Fragment key={index}>
                <tr className="border-t border-slate-100">
                  {inline.map((c) => (
                    <td key={c.name} className="px-2 py-1.5 align-top first:pl-3">
                      {c.type === "display"
                        ? <span className="block py-2 font-medium text-slate-800">{c.render ? c.render(row, rows) : row[c.name]}</span>
                        : <Control field={{ ...c, required: c.required }} values={row} value={row[c.name]} onChange={(next, picked) => update(index, c.name, next, picked)} id={`${field.name}-${index}-${c.name}`} />}
                    </td>
                  ))}
                  {!field.fixedRows && (
                    <td className="px-1 text-center">
                      <button type="button" aria-label="Remove line" onClick={() => onChange(rows.filter((_, i) => i !== index))} className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button>
                    </td>
                  )}
                </tr>
                {below.map((c) => {
                  const id = `${field.name}-${index}-${c.name}`;
                  return (
                    <tr key={c.name}>
                      <td colSpan={span} className="px-2 pb-2.5 pt-0 first:pl-3">
                        {/* On a phone the table scrolls sideways; this line keeps to the width in view. */}
                        <div className="sticky left-3 flex max-w-[calc(100vw-4.5rem)] flex-col gap-1 sm:static sm:max-w-none sm:flex-row sm:items-center sm:gap-3">
                          <label htmlFor={c.type === "display" ? undefined : id} className="shrink-0 text-xs font-medium text-slate-500">{c.label}{c.required && <span className="text-rose-600">*</span>}</label>
                          <div className="min-w-0 flex-1">
                            {c.type === "display"
                              ? <span className="block text-sm text-slate-700">{c.render ? c.render(row, rows) : row[c.name]}</span>
                              : <Control field={{ ...c, required: c.required }} values={row} value={row[c.name]} onChange={(next, picked) => update(index, c.name, next, picked)} id={id} />}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            {!rows.length && <tr><td colSpan={span} className="px-3 py-4 text-center text-sm text-slate-500">No lines yet</td></tr>}
            {rows.length > 0 && !shown.length && <tr><td colSpan={span} className="px-3 py-4 text-center text-sm text-slate-500">{search?.empty ? search.empty(term.trim()) : "No match"}</td></tr>}
          </tbody>
          {totals && (
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                {inline.map((c, i) => <td key={c.name} className="px-3 py-2.5 tabular-nums">{i === 0 ? "Total" : totals[c.name] ?? ""}</td>)}
                {!field.fixedRows && <td />}
              </tr>
            </tfoot>
          )}
          {total !== null && (
            <tfoot><tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900"><td className="px-3 py-2.5" colSpan={inline.length - 1}>Total</td><td className="px-2 py-2.5 tabular-nums">{field.formatTotal ? field.formatTotal(total) : total}</td>{!field.fixedRows && <td />}</tr></tfoot>
          )}
        </table>
      </div>
      {!field.fixedRows && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-1.5">
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => onChange([...rows, blank()])}>{field.addLabel || "Add line"}</Button>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------
// Validation: the same rules the browser applied before (required, email,
// number range), shown next to each field instead of in browser bubbles.
// ---------------------------------------------------------------------
const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const checkNumber = (value, field) => {
  const n = Number(value);
  const min = field.min ?? 0;
  if (Number.isNaN(n)) return "Enter a number.";
  if (n < min) return `Must be ${min} or more.`;
  if (field.max != null && n > field.max) return `Must be ${field.max} or less.`;
  return null;
};

const validate = (fields, values) => {
  const errors = {};
  for (const f of fields) {
    if (!f.name || isReadOnly(f, values) || ["display", "checkbox", "section", "note"].includes(f.type)) continue;
    if (f.showIf && !f.showIf(values)) continue;
    const v = values[f.name];
    if (f.type === "items") {
      const rows = Array.isArray(v) ? v : [];
      if (f.required && !rows.length) {
        errors[f.name] = "Add at least one line.";
        continue;
      }
      const editable = f.columns.filter((c) => c.type !== "display" && !c.readOnly);
      const missing = editable.filter((c) => c.required && rows.some((r) => isEmpty(r[c.name])));
      if (missing.length) {
        errors[f.name] = `Fill in ${missing.map((c) => c.label.toLowerCase()).join(", ")} on every line.`;
        continue;
      }
      for (const c of editable.filter((col) => col.type === "number")) {
        const problem = rows.map((r) => (isEmpty(r[c.name]) ? null : checkNumber(r[c.name], c))).find(Boolean);
        if (problem) {
          errors[f.name] = `${c.label}: ${problem}`;
          break;
        }
      }
      continue;
    }
    if (isEmpty(v) || (typeof v === "string" && !v.trim())) {
      if (isRequired(f, values)) errors[f.name] = f.type === "multiselect" ? "Choose at least one." : `${f.label || "This field"} is required.`;
      continue;
    }
    if (f.type === "email" && !EMAIL.test(String(v).trim())) errors[f.name] = "Enter a valid email address, like name@example.com.";
    if (f.type === "number") {
      const problem = checkNumber(v, f);
      if (problem) errors[f.name] = problem;
    }
  }
  return errors;
};

export const FormFields = ({ fields, values, setValue, errors = {} }) => (
  // Six columns: a field takes half the row, a third (span: "third") or all of it (span: 2, text areas and item lists).
  <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-6">
    {fields.filter((f) => !f.showIf || f.showIf(values)).map((field, index) => {
      if (field.type === "note") {
        return <div key={field.name || `note-${index}`} className="sm:col-span-6">{field.render(values)}</div>;
      }
      if (field.type === "section") {
        return (
          <div key={field.name || `section-${index}`} className={cx("sm:col-span-6", index > 0 && "border-t border-slate-100 pt-5")}>
            <h3 className="text-sm font-semibold text-slate-900">{field.label}</h3>
            {field.help && <p className="mt-0.5 text-xs text-slate-500">{field.help}</p>}
          </div>
        );
      }
      const id = `field-${field.name}`;
      const span = field.span === 2 || ["textarea", "items", "file", "multiselect"].includes(field.type) ? "sm:col-span-6" : field.span === "third" ? "sm:col-span-2" : "sm:col-span-3";
      const error = errors[field.name];
      return (
        <FieldWrap key={field.name} label={field.type === "checkbox" ? null : field.label} htmlFor={id} required={isRequired(field, values)} help={helpOf(field, values)} error={error} className={span}>
          {field.type === "items"
            ? <div data-invalid={error ? "true" : undefined}><ItemsField field={field} value={values[field.name]} invalid={Boolean(error)} onChange={(next) => setValue(field.name, next)} /></div>
            : <Control field={field} id={id} invalid={Boolean(error)} values={values} value={values[field.name]} onChange={(next, row) => setValue(field.name, next, row, field)} />}
        </FieldWrap>
      );
    })}
  </div>
);

/**
 * Modal form. `initial` may be an object or an async function returning one.
 * onSubmit(values) should throw on failure; its error is shown in the error
 * dialog and the form stays open with everything the person typed.
 */
export const FormModal = ({ open, title, subtitle, fields, initial, onSubmit, onClose, submitLabel = "Save", size = "md", intro, tone = "primary", icon }) => {
  const { meta } = useAuth();
  const formRef = useRef(null);
  const [values, setValues] = useState({});
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    // The modal is mounted fresh each time it opens, so state starts clean.
    let current = true;
    Promise.resolve(typeof initial === "function" ? initial() : initial)
      .then((data) => {
        if (!current) return;
        setValues(data || {});
        setReady(true);
      })
      .catch((err) => {
        if (!current) return;
        setLoadError(errorMessage(err));
        setReady(true);
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // After the first save attempt, messages update as the person types.
  const errors = submitted ? validate(fields, values) : {};
  const errorCount = Object.keys(errors).length;

  const setValue = (name, next, row, field) => {
    setDirty(true);
    setConfirmDiscard(false);
    setValues((previous) => {
      const updated = { ...previous, [name]: next };
      if (field?.onSelect) Object.assign(updated, field.onSelect(row, updated, meta) || {});
      return updated;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSubmitted(true);
    if (Object.keys(validate(fields, values)).length) {
      // Take the person to the first field that needs fixing.
      requestAnimationFrame(() => {
        formRef.current?.querySelector('[aria-invalid="true"], [data-invalid="true"] input, [data-invalid="true"] select')?.focus();
      });
      return;
    }
    setSaving(true);
    try {
      const visible = Object.fromEntries(fields.filter((f) => f.name && !["section", "note"].includes(f.type) && (!f.showIf || f.showIf(values))).map((f) => [f.name, values[f.name]]));
      await onSubmit({ ...values, ...visible });
    } catch (err) {
      showError(errorMessage(err), "Could not save");
    } finally {
      setSaving(false);
    }
  };

  // Closing with unsaved input asks first, instead of throwing the work away.
  const requestClose = () => {
    if (saving || confirmDiscard) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const onKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  // Once the fields are on screen, put the cursor in the first one.
  useEffect(() => {
    if (!ready) return;
    formRef.current?.querySelector("input:not([disabled]):not([type=checkbox]), select:not([disabled]), textarea:not([disabled])")?.focus();
  }, [ready]);

  const formId = `form-${useId().replace(/:/g, "")}`;

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={requestClose}
      size={size}
      icon={icon}
      tone={tone === "danger" ? "danger" : undefined}
      footer={confirmDiscard ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 animate-fade-in" role="alert">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <CircleAlert size={17} className="shrink-0 text-amber-600" aria-hidden />
            Discard the changes you made?
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" autoFocus onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
            <Button variant="danger" onClick={onClose}>Discard</Button>
          </div>
        </div>
      ) : (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
            <span><span className="font-semibold text-rose-600">*</span> Required</span>
            <span className="text-slate-300" aria-hidden>·</span>
            <Kbd>Ctrl</Kbd><span aria-hidden>+</span><Kbd>Enter</Kbd><span>to save</span>
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={requestClose} disabled={saving}>Cancel</Button>
            <Button type="submit" form={formId} loading={saving} disabled={!ready || Boolean(loadError)} variant={tone === "danger" ? "danger" : "primary"}>{saving ? "Saving..." : submitLabel}</Button>
          </div>
        </div>
      )}
    >
      <form ref={formRef} id={formId} onSubmit={submit} onKeyDown={onKeyDown} className="space-y-5" noValidate>
        {intro}
        <Alert tone="error">{loadError}</Alert>
        {errorCount > 0 && (
          <Alert tone="error">
            {errorCount === 1 ? "One field needs your attention" : `${errorCount} fields need your attention`} before this can be saved.
          </Alert>
        )}
        {ready ? (
          <fieldset disabled={saving} className="min-w-0 transition-opacity disabled:opacity-70">
            <FormFields fields={fields} values={values} setValue={setValue} errors={errors} />
          </fieldset>
        ) : <Spinner />}
      </form>
    </Modal>
  );
};
