import { categoryList } from "./category-list.js";

export const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

export function categoryOptions(
  personal,
  selected,
  { create = false, exclude, other = "Uncategorized" } = {},
) {
  return (
    categoryList(personal)
      .filter((c) => c !== exclude)
      .map(
        (c) =>
          `<option value="${escape(c)}" ${c === selected ? "selected" : ""}>${escape(c === "Other" ? other : c)}</option>`,
      )
      .join("") + (create ? '<option value="">+ New category…</option>' : "")
  );
}

export const newCategoryField = `<label class="new-category" hidden>New category name
  <input name="newCategory" maxlength="32" placeholder="e.g. Pets">
  <small>Added to all your category menus when you confirm.</small></label>`;
