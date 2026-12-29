// A small bilingual nearest-neighbor classifier. Each phrase is a fictional
// training example. Labels, item text and examples never leave this device.
const examples = {
  Food: [
    "Coffee shop",
    "dinner restaurant",
    "grocery market",
    "groceries supermarket",
    "pizza lunch",
    "breakfast bakery",
    "cafe sandwich",
    "snack juice",
    "brunch tea",
    "coffee beans",
    "takeout meal",
    "burger fries",
    "fruit vegetable",
    "bread milk",
    "mercado supermercado",
    "cafetería desayuno",
    "restaurante cena",
    "panadería pan",
    "almuerzo comida",
    "fruta verduras",
    "leche queso",
    "café tostada",
    "tacos helado",
    "agua mineral",
    "soup salad",
    "chicken rice",
    "arroz huevos",
    "arepas empanadas",
    "food delivery",
    "farmers produce",
    "seafood grill",
    "noodle bar",
    "deli buffet",
    "lunch tacos",
    "sushi ramen",
    "bakery pastry",
    "carnicería carnes",
    "pescado mariscos",
    "pizzería taquería",
    "verdulería frutas",
    "pastelería postre",
    "cerveza bar",
  ],
  Home: [
    "apartment rent",
    "monthly rent",
    "water bill",
    "power bill",
    "electricity utilities",
    "internet wifi",
    "home furniture",
    "house cleaning",
    "gas bill",
    "housing mortgage",
    "alquiler apartamento",
    "arriendo mensual",
    "factura agua",
    "electricidad luz",
    "muebles casa",
    "servicios hogar",
    "limpieza hogar",
    "household repair",
    "plumbing pipes",
    "kitchen appliances",
    "maintenance repairs",
    "house insurance",
    "building maintenance",
    "calefacción gas",
    "reparación plomería",
    "mantenimiento vivienda",
    "edificio administración",
    "renta vivienda",
    "acueducto energía",
  ],
  Transport: [
    "city bus",
    "metro ride",
    "train station",
    "subway pass",
    "taxi cab",
    "tram ticket",
    "bike rental",
    "fuel gas station",
    "parking garage",
    "toll road",
    "bus fare",
    "commuter rail",
    "viaje metro",
    "autobús urbano",
    "pasaje tren",
    "combustible gasolina",
    "gasolinera combustible",
    "peaje carretera",
    "parqueadero estacionamiento",
    "tranvía taxi",
    "bicycle rental",
    "car repair",
    "motorcycle fuel",
    "rideshare commute",
    "gasoline petrol",
    "bicicleta pública",
    "taller mecánico",
    "transporte público",
    "pasajes colectivos",
    "bus urbano",
  ],
  Travel: [
    "hotel room",
    "flight booking",
    "airline ticket",
    "hostel stay",
    "vacation lodging",
    "airfare luggage",
    "camping resort",
    "vuelo avión",
    "alojamiento hotel",
    "hospedaje hostal",
    "equipaje aerolínea",
    "reserva habitación",
    "inn motel",
    "overnight stay",
    "resort cabin",
    "flights airways",
    "holiday resort",
    "posada estancia",
    "vuelos nacionales",
    "vacaciones cabaña",
    "maletas alojamiento",
  ],
  Shopping: [
    "clothes shoes",
    "clothing boutique",
    "shirt jeans",
    "electronics headphones",
    "clothing store",
    "jacket socks",
    "clothes purchase",
    "ropa zapatos",
    "tienda ropa",
    "camisa pantalón",
    "electrónica audífonos",
    "chaqueta medias",
    "bag backpack",
    "fashion outlet",
    "footwear boots",
    "computer laptop",
    "phone case",
    "bolso mochila",
    "calzado botas",
    "accesorios celular",
    "portátil computador",
    "vestido falda",
  ],
  Health: [
    "doctor visit",
    "dentist checkup",
    "prescription pharmacy",
    "medicine clinic",
    "dental hospital",
    "medical appointment",
    "farmacia medicamentos",
    "médico consulta",
    "hospital clínica",
    "dentista dental",
    "cita médica",
    "medicina receta",
    "vision optician",
    "blood test",
    "vaccination treatment",
    "optical glasses",
    "physiotherapy rehabilitation",
    "physical therapy",
    "laboratorio análisis",
    "examen médico",
    "óptica lentes",
    "fisioterapia terapia",
    "salud vacunas",
    "análisis sangre",
  ],
  Leisure: [
    "cinema movie",
    "concert tickets",
    "theater show",
    "museum admission",
    "games arcade",
    "gym membership",
    "streaming subscription",
    "sports event",
    "cine película",
    "concierto entradas",
    "teatro espectáculo",
    "museo entrada",
    "boat tour",
    "gimnasio cuota",
    "juegos ocio",
    "bowling games",
    "craft workshop",
    "art class",
    "pottery ceramics",
    "music festival",
    "streaming movies",
    "clases cerámica",
    "bolos billar",
    "suscripción series",
    "películas streaming",
    "parque atracciones",
    "festival música",
  ],
};

// Payment and frequency words occur across unrelated categories.
const generic = new Set([
  "monthly",
  "purchase",
  "bill",
  "store",
  "shop",
  "ticket",
  "tickets",
  "booking",
  "rental",
  "cuota",
  "mensual",
  "compra",
  "pago",
  "tienda",
  "factura",
  "reserva",
]);
const tokens = (text) =>
  (
    text
      .slice(0, 240)
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .match(/\p{L}{3,}/gu) ?? []
  ).filter((w) => !generic.has(w));
const training = Object.entries(examples).flatMap(([category, phrases]) =>
  phrases.map((text) => ({ category, words: new Set(tokens(text)) })),
);
const weights = new Map();
for (const { words } of training)
  for (const word of words) weights.set(word, (weights.get(word) ?? 0) + 1);
for (const [word, count] of weights)
  weights.set(word, Math.log(training.length / count) ** 2);
const norm = (words) =>
  Math.sqrt([...words].reduce((sum, w) => sum + weights.get(w), 0));
for (const example of training) example.norm = norm(example.words);

// Keep known words intact. Only accept a plural reduction when the resulting
// word is in the training vocabulary, e.g. cafés → cafe or hoteles → hotel.
function knownWord(word) {
  if (weights.has(word)) return word;
  if (!word.endsWith("s")) return;
  const stem = word.slice(0, -1);
  if (weights.has(stem)) return stem;
  if (word.endsWith("es")) {
    const short = word.slice(0, -2);
    if (weights.has(short)) return short;
    if (word.endsWith("ies")) {
      const singular = word.slice(0, -3) + "y";
      if (weights.has(singular)) return singular;
    }
  }
}

// Ignore common card prefixes and explicit transaction references only.
// Keep branch names and bare numbers, which may identify distinct merchants.
function merchant(text) {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(
      /^\s*(?:pos purchase|pos|debit card|compra con tarjeta|compra pos)\s+/,
      "",
    )
    .replace(
      /\s+(?:(?:ref|ticket|auth|referencia)\s*[:#-]?\s*|#)(?=[a-z0-9-]*\d)[a-z0-9-]{3,}\s*$/,
      "",
    )
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
// Prefer a consistent prior choice for this description in this journal.
// Contradictory history, weak matches and near ties get no suggestion.
export function suggestCategory(label, items = [], history = [], editing) {
  const key = (text) =>
    text.trim().toLowerCase().normalize("NFC").replace(/\s+/g, " ");
  const name = key(label);
  if (name) {
    const merchantKey = merchant(label);
    const learned =
      merchantKey.length >= 4
        ? history.filter(
            (row) =>
              row !== editing &&
              !row.income &&
              row.amount > 0 &&
              row.category !== "Other" &&
              merchant(row.label) === merchantKey,
          )
        : [];
    const categories = new Set(learned.map((row) => row.category));
    if (categories.size > 1) return null;
    if (learned.length >= 2)
      return {
        category: learned[0].category,
        reason:
          "Your " + learned.length + " previous purchases at this merchant",
      };
    const matches = new Set(
      history
        .filter(
          (row) =>
            row !== editing &&
            !row.income &&
            row.category !== "Other" &&
            key(row.label) === name,
        )
        .map((row) => row.category),
    );
    if (matches.size > 1) return null;
    if (matches.size)
      return { category: [...matches][0], reason: "Your previous choice" };
  }
  const words = new Set(
    [label, ...items].flatMap(tokens).map(knownWord).filter(Boolean),
  );
  if (!words.size) return null;
  if (
    words.size === 1 &&
    ["gas", "agua", "water", "alquiler", "cleaning", "servicios"].some((w) =>
      words.has(w),
    )
  )
    return null;
  const length = norm(words);
  const neighbors = training
    .map((example) => {
      let dot = 0;
      for (const w of example.words) if (words.has(w)) dot += weights.get(w);
      return {
        category: example.category,
        score: dot / (length * example.norm),
      };
    })
    .filter((n) => n.score > 0)
    .sort((a, b) => b.score - a.score);
  const votes = new Map();
  for (const { category, score } of neighbors.slice(0, 5))
    votes.set(category, (votes.get(category) ?? 0) + score ** 2);
  const [[category, score], [, next]] = [...votes]
    .sort((a, b) => b[1] - a[1])
    .concat([[null, 0]]);
  if (score < 0.18 || next >= score * 0.55) return null;
  return { category, reason: "On-device AI" };
}

export function showSuggestion(root, select, suggestion) {
  const choice = select.value === "Other" && suggestion;
  root.hidden = !choice;
  if (!choice) {
    root.replaceChildren();
    return;
  }
  const { category, reason } = choice;
  const caption = reason + " suggests " + category;
  if (root.firstChild?.textContent === caption) return;
  const text = document.createElement("span");
  text.textContent = caption;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Use " + category;
  button.onclick = () => {
    select.value = category;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.focus({ preventScroll: true });
  };
  root.replaceChildren(text, button);
}
