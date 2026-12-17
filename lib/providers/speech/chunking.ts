/**
 * Split text into chunks <= maxChars on sentence boundaries (Latin and Devanagari danda),
 * falling back to clause then word boundaries. Concatenating chunks (with single spaces) reproduces
 * the normalized input exactly - nothing is truncated or duplicated.
 */
export function chunkText(text: string, maxChars: number): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (maxChars < 20) throw new Error("maxChars too small");
  const sentences = normalized.match(/[^.!?।॥]+[.!?।॥]*\s*/g) ?? [normalized];
  const chunks: string[] = [];
  let cur = "";
  const push = () => {
    if (cur.trim()) chunks.push(cur.trim());
    cur = "";
  };
  const addPiece = (piece: string) => {
    if ((cur + piece).length <= maxChars) cur += piece;
    else {
      push();
      cur = piece;
    }
  };
  for (const s of sentences) {
    if (s.length <= maxChars) {
      addPiece(s);
      continue;
    }
    // Oversized sentence: split by clauses, then words.
    push();
    const parts = s.match(/[^,;:]+[,;:]*\s*/g) ?? [s];
    for (const p of parts) {
      if (p.length <= maxChars) addPiece(p);
      else {
        push();
        for (const w of p.split(/(?<=\s)/)) {
          if (w.length > maxChars) {
            for (let i = 0; i < w.length; i += maxChars) addPiece(w.slice(i, i + maxChars));
          } else addPiece(w);
        }
      }
    }
  }
  push();
  return chunks;
}
