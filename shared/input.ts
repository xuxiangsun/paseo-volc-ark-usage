import { z } from "zod";

// `home` is the account's isolated HOME (credential store root).
// `arkcli` is the resolved absolute path to the arkcli native binary.
export const inputSchema = z
  .object({
    home: z.string().min(1),
    arkcli: z.string().min(1),
  })
  .strict();

export type UsageInput = z.infer<typeof inputSchema>;
