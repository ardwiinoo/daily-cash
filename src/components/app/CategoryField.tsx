"use client";

import { SelectField } from "@/components/SelectField";
import { type Category, categoryName } from "@/lib/domain/categories";
import { CategoryBadge } from "./Badge";

type Props = { label: string; value: string; cats: Category[]; options: Category[]; onChange: (id: string) => void; all?: string };

/** A category from a list, each with its picture. `all` adds a first choice for "no particular one". */
export function CategoryField({ label, value, cats, options, onChange, all }: Props) {
  const list = options.map((c) => ({ value: c.id, label: c.archived ? `${c.name} (arsip)` : c.name, mark: <CategoryBadge cats={cats} id={c.id} small /> }));
  const known = value === "" || options.some((c) => c.id === value);
  return <SelectField label={label} value={value} onChange={onChange} options={[...(all ? [{ value: "", label: all }] : []), ...list, ...(known ? [] : [{ value, label: categoryName(cats, value) }])]} />;
}
