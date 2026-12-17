import { useMemo, useState, type ReactNode } from "react";
import type { Edit, Preview, Review } from "./model";
import { Row, Section, type T } from "./widgets";
import { copy } from "./locales";
import * as I from "./icons";

const id = (path: string[]) => JSON.stringify(path);
type Item = Review["entries"][number];
const containers = ["dictionary", "array"];
const types = [
  "string",
  "integer",
  "bool",
  "real",
  "data",
  "date",
  ...containers,
];
const defaults: Record<string, string> = {
  bool: "false",
  real: "0.0",
  integer: "0",
};
function description(kind: string, t: T) {
  const labels: Record<string, string> = {
    integer: t("Integer", "Целое"),
    real: t("Real", "Вещественное"),
    bool: t("Boolean", "Логическое"),
    string: t("String", "Строка"),
    date: t("Date", "Дата"),
    data: t("Data · HEX", "Данные · HEX"),
    array: t("Array", "Массив"),
    dictionary: t("Dictionary", "Словарь"),
    readonly: t("Read-only", "Только чтение"),
  };
  return labels[kind] ?? kind;
}
function indexOf(view: Review | Preview) {
  const children = new Map<string, Item[]>(),
    folders = new Map<string, Item>();
  const index = (item: Item) => {
    const [path] = item;
    if (!path.length) return;
    const parent = id(path.slice(0, -1));
    const list = children.get(parent) ?? [];
    list.push(item);
    children.set(parent, list);
  };
  for (const item of view.containers) {
    folders.set(id(item[0]), item);
    index(item);
  }
  for (const item of view.entries) index(item);
  for (const [parent, items] of children)
    if (folders.get(parent)?.[1] === "array")
      items.sort((a, b) => Number(a[0].at(-1)) - Number(b[0].at(-1)));
  return { children, folders };
}
export function PlistEditor({
  t,
  review,
  draft,
  edits,
  redo,
  preview,
  stage,
  results,
  busy,
  reveal,
}: {
  t: T;
  review: Review;
  draft?: Preview;
  edits: Edit[];
  redo: Edit[];
  preview: (next: Edit[], redo: Edit[]) => Promise<boolean>;
  stage: () => void;
  results: ReactNode;
  busy: boolean;
  reveal: ReactNode;
}) {
  const view = draft ?? review;
  const { children, folders } = useMemo(() => indexOf(view), [view]);
  const [path, enter] = useState<string[]>([]);
  const [query, search] = useState(""),
    [limit, more] = useState(100);
  const [adding, show] = useState(false),
    [key, rename] = useState(""),
    [type, select] = useState("string"),
    [value, fill] = useState("");
  const folder = folders.get(id(path)) ?? folders.get("[]");
  const current = folder?.[0] ?? [];
  const isArray = folder?.[1] === "array";
  const go = (to: string[]) => {
    enter(to);
    search("");
    more(100);
    show(false);
  };
  const filter = query.trim().toLowerCase();
  const items = filter
    ? [...view.containers, ...view.entries].filter(
        ([p, k, v]) =>
          p.length &&
          (p.join(" | ") + " " + k + " " + v).toLowerCase().includes(filter),
      )
    : (children.get(id(current)) ?? (folders.size ? [] : view.entries));
  const apply = (edit: Edit) => preview([...edits, edit], []);
  const blocked = busy || view.truncated || edits.length >= 128;
  const add = async () => {
    const field = isArray ? folder![2] : key;
    if (
      await apply({ op: "add", kind: type, path: [...current, field], value })
    ) {
      show(false);
      rename("");
      fill("");
      select("string");
    }
  };
  const explainPicker =
    review.version &&
    /^1\.0\.[5-8]$/.test(review.version) &&
    current.length === 2 &&
    current[0] === "Misc" &&
    current[1] === "Boot" &&
    !filter;
  const controls = (
    <div className="buttons">
      <button
        disabled={busy || !edits.length}
        onClick={() => preview(edits.slice(0, -1), [...redo, edits.at(-1)!])}
      >
        {t(...copy.undo)}
      </button>
      <button
        disabled={busy || !redo.length}
        onClick={() => preview([...edits, redo.at(-1)!], redo.slice(0, -1))}
      >
        {t(...copy.redo)}
      </button>
      <button
        className="primary"
        disabled={
          busy ||
          !draft ||
          !edits.length ||
          draft.digest === review.files["OC/config.plist"]
        }
        onClick={stage}
      >
        {t(...copy.backUpAndStage)} · {edits.length}
      </button>
      {reveal}
    </div>
  );
  return (
    <>
      <Section
        title={t(...copy.workingCopy)}
        tools={
          <input
            type="search"
            aria-label={t("Search keys and values", "Поиск ключей и значений")}
            placeholder={t("Key or value", "Ключ или значение")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(100);
              show(false);
            }}
          />
        }
      >
        {controls}
        <p>
          {view.truncated
            ? t(
                "Large configuration. Partial read-only view.",
                "Большая конфигурация. Доступен частичный просмотр без правок.",
              )
            : t(...copy.first200MatchesPrivateKeysAre)}
        </p>
        {draft && edits.length > 0 && (
          <details open className="change-list">
            <summary>
              {t("Preview", "Предпросмотр")} · {edits.length}
            </summary>
            {edits.map((edit, i) => (
              <Row key={i} name={<code>{edit.path.join(" | ")}</code>}>
                <code>
                  {edit.op === "add"
                    ? "+ " + description(edit.kind!, t)
                    : draft.changes[i]?.[0]}{" "}
                  →{" "}
                  {edit.op === "remove"
                    ? t("Remove", "Удалить")
                    : draft.changes[i]?.[1]}
                </code>
              </Row>
            ))}
            <small>SHA-256 · {draft.digest}</small>
          </details>
        )}
        {edits.length >= 128 && (
          <p>
            {t(
              "128 edits reached. Stage the copy or undo an edit.",
              "Предел в 128 изменений. Подготовьте копию или отмените правку.",
            )}
          </p>
        )}
        {results}
      </Section>
      <section className="panel plist-editor">
        <div className="buttons crumbs">
          <button onClick={() => go([])}>
            <I.TreeStructure />
            config.plist
          </button>
          {current.map((k, i) => (
            <button key={i} onClick={() => go(current.slice(0, i + 1))}>
              <I.CaretRight />
              {k}
            </button>
          ))}
          {!filter && folder && (
            <button disabled={blocked} onClick={() => show(!adding)}>
              <I.Plus />
              {t("Add", "Добавить")}
            </button>
          )}
        </div>
        {explainPicker && (
          <details className="picker-guide">
            <summary>
              OpenCore {review.version} · {t("Boot picker", "Меню загрузки")}
            </summary>
            <p>
              <b>ShowPicker</b> ·{" "}
              {t(
                "Show the list of boot entries at startup.",
                "Показывать список вариантов при загрузке.",
              )}
            </p>
            <p>
              <b>Timeout</b> ·{" "}
              {t(
                "Seconds before starting the default entry. Zero disables the countdown.",
                "Время в секундах до запуска варианта по умолчанию. Ноль отключает отсчёт.",
              )}
            </p>
            <p>
              <b>HideAuxiliary</b> ·{" "}
              {t(
                "Hide auxiliary entries in the picker.",
                "Скрывать вспомогательные пункты меню.",
              )}
            </p>
            <small>
              OpenCore {review.version} · Configuration.pdf · Misc | Boot
            </small>
          </details>
        )}
        {adding && (
          <div className="buttons add-value">
            {isArray ? (
              <b>#{folder?.[2]}</b>
            ) : (
              <input
                placeholder={t("New key", "Новый ключ")}
                value={key}
                onChange={(e) => rename(e.target.value)}
              />
            )}
            <select
              aria-label={t("Value type", "Тип значения")}
              value={type}
              onChange={(e) => {
                select(e.target.value);
                fill(defaults[e.target.value] ?? "");
              }}
            >
              {types.map((k) => (
                <option key={k} value={k}>
                  {description(k, t)}
                </option>
              ))}
            </select>
            {type === "bool" ? (
              <select value={value} onChange={(e) => fill(e.target.value)}>
                <option>true</option>
                <option>false</option>
              </select>
            ) : (
              !containers.includes(type) && (
                <input
                  placeholder={
                    type === "date"
                      ? "2026-01-01T00:00:00Z"
                      : type === "data"
                        ? "0A FF"
                        : t("Value", "Значение")
                  }
                  value={value}
                  onChange={(e) => fill(e.target.value)}
                />
              )
            )}
            <button
              disabled={blocked || (!isArray && !key.trim())}
              onClick={add}
            >
              {t("Insert", "Вставить")}
            </button>
          </div>
        )}
        {items.slice(0, limit).map(([p, k, v]) => {
          const label = filter ? p.join(" | ") : p.at(-1)!;
          const branch = containers.includes(k);
          return (
            <div className="plist-row" key={id(p) + k + v}>
              {branch ? (
                <button className="link" onClick={() => go(p)}>
                  <I.FolderOpen weight="fill" />
                  {label}
                </button>
              ) : (
                <b>{label}</b>
              )}
              <small>{description(k, t)}</small>
              {branch ? (
                <button className="link" onClick={() => go(p)}>
                  {v}
                  <I.CaretRight />
                </button>
              ) : k === "readonly" ? (
                <code>{v}</code>
              ) : k === "bool" ? (
                <select
                  disabled={blocked}
                  aria-label={label}
                  value={v}
                  onChange={(e) => apply({ path: p, value: e.target.value })}
                >
                  <option>true</option>
                  <option>false</option>
                </select>
              ) : (
                <textarea
                  disabled={blocked}
                  rows={v.includes("\n") ? 3 : 1}
                  spellCheck={false}
                  aria-label={label}
                  defaultValue={v}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.currentTarget.value = v;
                      e.currentTarget.blur();
                    } else if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={async (e) => {
                    const field = e.currentTarget;
                    if (
                      field.value !== v &&
                      !(await apply({ path: p, value: field.value }))
                    )
                      field.value = v;
                  }}
                />
              )}
              <button
                className="icon-btn"
                aria-label={t("Remove ", "Удалить ") + label}
                disabled={blocked || k === "readonly" || (branch && v !== "0")}
                title={
                  branch && v !== "0"
                    ? t(
                        "Remove children first",
                        "Сначала удалите дочерние элементы",
                      )
                    : t("Remove", "Удалить")
                }
                onClick={() => apply({ op: "remove", path: p, value: "" })}
              >
                <I.X />
              </button>
            </div>
          );
        })}
        {items.length === 0 && <p>{t(...copy.noEntries)}</p>}
        {items.length > limit && (
          <button onClick={() => more(limit + 100)}>
            {t("Show more", "Показать ещё")} · {limit} | {items.length}
          </button>
        )}
      </section>
    </>
  );
}
