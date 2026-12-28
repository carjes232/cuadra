import { suggestCategory } from "../web/categories.js";
const examples = {
  Food: [
    "weekly groceries",
    "grabbed lunch on my break",
    "pan y leche",
    "compras del súper para la semana",
  ],
  Home: [
    "rent",
    "paid the electric bill",
    "recibo del agua",
    "gas para la estufa",
  ],
  Travel: [
    "round trip airfare",
    "two nights at a hotel",
    "vuelo de ida",
    "reserva de hostal para el finde",
  ],
  Transport: [
    "bus fare",
    "cab back from work",
    "recarga del metro",
    "taxi al centro",
  ],
  Health: [
    "dental checkup",
    "picked up my prescription",
    "consulta médica",
    "pastillas para la alergia",
  ],
  Leisure: [
    "movie tickets",
    "bowling with friends",
    "entrada al concierto",
    "una partida de billar",
  ],
  Shopping: [
    "new jeans",
    "bought a pair of headphones",
    "zapatos",
    "una mochila para el trabajo",
  ],
  Other: ["misc", "paid in cash", "varios", "pago de ayer"],
};
// Fixed synthetic evaluation, separate from training. "Other" expects abstention.
let correct = 0,
  wrong = 0,
  missed = 0,
  declined = 0;
for (const [expected, list] of Object.entries(examples)) {
  for (const text of list) {
    const predicted = suggestCategory(text)?.category;
    if (predicted === expected) correct++;
    else if (predicted) wrong++;
    else if (expected === "Other") declined++;
    else missed++;
    if (predicted !== expected && (predicted || expected !== "Other"))
      console.log({ text, expected, result: predicted ?? "no suggestion" });
  }
}
console.log({ correct, wrong, missed, declined });
