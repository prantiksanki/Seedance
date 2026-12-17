"use client";
import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { CHARACTER_PRESETS } from "@/lib/planning/templates";
import type { CharacterT } from "./editor-types";
import { Button, Card, Field, Input, Notice, Select, Textarea } from "./ui";

function CharacterRow({ c, onChange }: { c: CharacterT; onChange: () => void }) {
  const [d, setD] = useState(c);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof CharacterT) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  const save = async () => {
    try { await api(`/api/characters/${c.id}`, { method: "PATCH", json: { name: d.name, appearance: d.appearance, skinTone: d.skinTone, clothing: d.clothing, hairstyle: d.hairstyle, attributes: d.attributes, palette: d.palette, consistency: d.consistency } }); onChange(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><Input value={d.name} onChange={set("name")} /></Field>
        <Field label="Skin tone"><Input value={d.skinTone ?? ""} onChange={set("skinTone")} /></Field>
        <Field label="Clothing & ornaments"><Input value={d.clothing ?? ""} onChange={set("clothing")} /></Field>
        <Field label="Hairstyle"><Input value={d.hairstyle ?? ""} onChange={set("hairstyle")} /></Field>
        <Field label="Sacred attributes"><Input value={d.attributes ?? ""} onChange={set("attributes")} /></Field>
        <Field label="Color palette"><Input value={d.palette ?? ""} onChange={set("palette")} /></Field>
      </div>
      <Field label="Appearance"><Textarea value={d.appearance} onChange={set("appearance")} className="min-h-16" /></Field>
      <Field label="Consistency instructions" hint="Repeated in every scene prompt this character appears in."><Textarea value={d.consistency ?? ""} onChange={set("consistency")} className="min-h-16" /></Field>
      {err && <Notice tone="error">{err}</Notice>}
      <div className="flex gap-2">
        <Button onClick={save}><Save className="size-4" aria-hidden /> Save</Button>
        <Button variant="danger" onClick={async () => { if (confirm(`Remove ${c.name}?`)) { await api(`/api/characters/${c.id}`, { method: "DELETE" }); onChange(); } }}><Trash2 className="size-4" aria-hidden /> Remove</Button>
      </div>
    </div>
  );
}

export function CharacterBible({ projectId, characters, onChange }: { projectId: string; characters: CharacterT[]; onChange: () => void }) {
  const [preset, setPreset] = useState("krishna");
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-medium">Character Bible</h2>
        <p className="text-sm text-muted">Appearance notes are added to every scene prompt that features the character. Generative models can still drift between scenes; consistency is not guaranteed. Changes apply to scenes generated next.</p>
      </div>
      {characters.map((c) => <CharacterRow key={c.id} c={c} onChange={onChange} />)}
      <div className="flex flex-wrap items-end gap-2">
        <Select value={preset} onChange={(e) => setPreset(e.target.value)} className="max-w-56" aria-label="Character preset">
          {Object.entries(CHARACTER_PRESETS).map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}<option value="">Blank character</option>
        </Select>
        <Button variant="outline" onClick={async () => { await api(`/api/projects/${projectId}/characters`, { method: "POST", json: preset ? { preset } : { name: "New character", appearance: "Describe the character" } }); onChange(); }}><Plus className="size-4" aria-hidden /> Add character</Button>
      </div>
    </Card>
  );
}
