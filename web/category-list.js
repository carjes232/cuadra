const builtIn = [
  "Other",
  "Food",
  "Home",
  "Transport",
  "Travel",
  "Shopping",
  "Health",
  "Leisure",
];

export function categoryList(personal) {
  return [...builtIn, ...(personal?.customCategories ?? [])];
}

export function categoryName(input, existing) {
  if (typeof input !== "string" || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(input))
    throw Error("Use a single line of visible text.");
  const name = input.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!name || name.length > 32)
    throw Error("Enter a category name of up to 32 characters.");
  const reserved = [
    ...builtIn,
    "Uncategorized",
    "Income",
    "Refund",
    ...existing,
  ];
  if (reserved.some((n) => n.toLowerCase() === name.toLowerCase()))
    throw Error("That name is already in use. Choose another name.");
  return name;
}

// An empty option is an explicit request to create a category. Validation is
// side-effect free, so previewing or canceling a draft never changes the list.
export function readCategory(personal, selected, newName) {
  if (selected === "" && newName !== undefined)
    return categoryName(newName, personal.customCategories);
  if (!categoryList(personal).includes(selected))
    throw Error("Choose a category.");
  return selected;
}

export function keepCategory(personal, name) {
  if (!categoryList(personal).includes(name))
    personal.customCategories.push(
      categoryName(name, personal.customCategories),
    );
}

export function entriesUsing(books, name) {
  return books.flatMap((book) =>
    book.entries.filter((e) => e.category === name),
  );
}

// Group rows are stored only once. Update even unlinked groups and past months
// so a renamed category keeps its history and its local suggestions.
export function changeCategory(books, oldName, input, remove = false) {
  const personal = books[0];
  const names = personal.customCategories;
  const index = names.indexOf(oldName);
  if (index === -1) throw Error("Choose a custom category.");
  const remaining = names.filter((name) => name !== oldName);
  const target = remove
    ? readCategory({ customCategories: remaining }, input)
    : categoryName(input, remaining);
  const entries = entriesUsing(books, oldName);
  for (const schedule of personal.schedules)
    if (schedule.category === oldName) schedule.category = target;
  // Reassign purchases and future charges, never silently merge spending limits.
  if (remove)
    personal.categoryBudgets = personal.categoryBudgets.filter(
      (b) => b.category !== oldName,
    );
  else
    for (const budget of personal.categoryBudgets)
      if (budget.category === oldName) budget.category = target;
  if (remove) names.splice(index, 1);
  else names[index] = target;
  for (const entry of entries) entry.category = target;
  return target;
}
