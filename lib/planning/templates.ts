import type { CharacterLike } from "./prompt-builder";

/** Artistic starting points. Users can edit every field; none are claims about canonical iconography. */
export const CHARACTER_PRESETS: Record<string, Omit<CharacterLike, "id">> = {
  krishna: {
    name: "Shri Krishna",
    appearance: "youthful, serene smile, large lotus-shaped eyes",
    skinTone: "deep blue",
    clothing: "yellow dhoti (pitambara), gold ornaments, flower garland",
    hairstyle: "dark curls with a peacock-feather crown",
    attributes: "bansuri flute when the story calls for it",
    palette: "blue, yellow, gold, green",
  },
  radha: {
    name: "Radha",
    appearance: "graceful, gentle expression",
    skinTone: "warm golden",
    clothing: "rose-pink and saffron lehenga with gold jewellery",
    hairstyle: "long braided hair with flowers",
    palette: "rose, saffron, gold",
  },
  shiva: {
    name: "Mahadev (Shiv Ji)",
    appearance: "meditative calm, third eye on the forehead",
    skinTone: "ash-toned with a soft blue glow",
    clothing: "tiger-skin wrap, rudraksha necklace",
    hairstyle: "matted locks with crescent moon and flowing Ganga",
    attributes: "trident (trishul) and damaru when appropriate",
    palette: "deep indigo, silver, ash white",
  },
  durga: {
    name: "Maa Durga",
    appearance: "radiant, compassionate yet powerful, multiple arms",
    skinTone: "warm golden",
    clothing: "red and gold sari, crown and ornaments",
    attributes: "lion mount, divine weapons held with grace",
    palette: "red, gold, saffron",
  },
  jagannath: {
    name: "Lord Jagannath",
    appearance: "Pattachitra-inspired: large round eyes, broad rounded face, in the traditional Puri form",
    skinTone: "dark",
    clothing: "bright cloth and flower garlands",
    attributes: "with Balabhadra and Subhadra at the Puri temple setting",
    palette: "black, red, yellow, white",
  },
  ram: {
    name: "Lord Ram",
    appearance: "noble, calm, dignified",
    skinTone: "blue-green",
    clothing: "royal dhoti, gold ornaments, quiver",
    attributes: "bow (Kodanda)",
    palette: "teal, gold, saffron",
  },
  ganesha: {
    name: "Lord Ganesha",
    appearance: "gentle elephant face, kind eyes, round belly",
    skinTone: "warm orange-red",
    clothing: "yellow dhoti, gold crown and ornaments",
    attributes: "modak, mouse companion",
    palette: "orange, red, gold",
  },
};

export const TEMPLATES = [
  { id: "krishna-leela", title: "Krishna Leela: Makhan Chor", deity: "krishna", topic: "Little Krishna and the butter pots of Gokul", durationSec: 60 },
  { id: "shiv-story", title: "Mahadev and the Descent of Ganga", deity: "shiva", topic: "How Shiv Ji held the Ganga in his locks", durationSec: 60 },
  { id: "durga-maa", title: "Maa Durga's Victory", deity: "durga", topic: "Maa Durga and the triumph of good over evil", durationSec: 60 },
  { id: "jagannath", title: "Jagannath Rath Yatra", deity: "jagannath", topic: "The Rath Yatra of Lord Jagannath, Balabhadra and Subhadra at Puri", durationSec: 60 },
] as const;
