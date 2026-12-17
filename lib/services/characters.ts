import { z } from "zod";

export const characterSchema = z.object({
  preset: z.string().optional(),
  name: z.string().min(1).max(100).optional(),
  appearance: z.string().min(1).max(1000).optional(),
  skinTone: z.string().max(200).nullish(),
  clothing: z.string().max(500).nullish(),
  hairstyle: z.string().max(300).nullish(),
  attributes: z.string().max(500).nullish(),
  palette: z.string().max(200).nullish(),
  animationStyle: z.string().max(200).nullish(),
  consistency: z.string().max(1000).nullish(),
  referenceAssetIds: z.array(z.string()).max(8).optional(),
});
