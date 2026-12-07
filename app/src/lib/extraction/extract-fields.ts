// Claude proposes each field with page + verbatim quote; verify-citation.ts decides.
import { z } from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { guarded, configuredModel } from "../llm/client";
import type { Exception, ExtractedFieldRecord } from "../calc-engine/types";
import { IPO_FIELDS, type FieldSpec } from "./field-specs";
import { checkCitation, locateQuote, toRecord, type CitationCheck, type ProposedField, type SourcePage } from "./verify-citation";

const Proposed = z.object({
  fields: z.array(
    z.object({
      key: z.string(),
      found: z.boolean(),
      value: z.string().nullable(),
      numeric_value: z.number().nullable(),
      period: z.string().nullable(),
      page: z.number().int().nullable(),
      quote: z.string().nullable(),
      confidence: z.number(),
    })
  ),
});

const SYSTEM = `You extract facts from Indian IPO offer documents (RHP, anchor filings, price band ads) for a bank's investment committee.
Rules:
- Use only the text provided. Never infer, compute or recall a value from memory. If a field is not stated, set found=false and leave value, page and quote null.
- "page" is the number in the [[PAGE n]] marker the fact appears under.
- "quote" is a short verbatim span copied character-for-character from that page that contains the value (max ~200 characters). Code will check it against the page, so do not paraphrase or fix typos.
- numeric_value: the number exactly as written in the quote, in the field's stated unit. Do no unit conversion and no arithmetic. If the document states a different unit than requested (e.g. lakh or crore when ₹ million is requested), set numeric_value null and put the as-written figure with its unit in value.
- A placeholder such as "[●]" means the figure is not stated: set found=false.
- For financial years, use the latest full financial year in the restated statements (not a stub period) and say which year in "period".
- confidence: 0-1, your certainty that this is the right figure for this field and period.
Return one entry for every requested key, in order.`;

export interface ExtractionResult {
  records: ExtractedFieldRecord[];
  checks: Record<string, CitationCheck>;
  exceptions: Exception[];
  proposals: ProposedField[]; // the model's raw answers, kept to measure "model alone" vs "model + verifier"
  costUsd: number;
  spentUsd: number;
}

export function renderPages(pages: SourcePage[]): string {
  return pages.map((p) => `[[PAGE ${p.page}]]\n${p.text}`).join("\n\n");
}

/** Turn verified/flagged proposals into the brief's records + exceptions. Pure; tested. */
export function assemble(specs: FieldSpec[], proposals: ProposedField[], pages: SourcePage[], sourceFile: string) {
  const records: ExtractedFieldRecord[] = [];
  const checks: Record<string, CitationCheck> = {};
  const exceptions: Exception[] = [];
  for (const spec of specs) {
    const p: ProposedField =
      proposals.find((x) => x.key === spec.key) ?? { key: spec.key, found: false, value: null, numeric_value: null, period: null, page: null, quote: null, confidence: 0 };
    const check = checkCitation(pages, p);
    checks[spec.key] = check;
    const correctedPage = check === "page_corrected" && p.quote ? locateQuote(pages, p.quote) : null;
    records.push(toRecord(p, check, { label: spec.label, unit: spec.unit, sourceFile, correctedPage }));
    if (check === "verified" || check === "page_corrected") continue;
    exceptions.push({
      id: `EXC-${spec.key}`,
      kind: check === "not_found_in_document" ? "missing_field" : "low_confidence",
      description:
        check === "not_found_in_document"
          ? `${spec.label} not found in ${sourceFile}.`
          : check === "quote_not_on_page"
            ? `${spec.label}: the cited text was not found on p.${p.page} — possible misread. Check the page.`
            : check === "value_not_in_quote"
              ? `${spec.label}: value "${p.numeric_value ?? p.value}" does not appear in the cited text on p.${p.page}.`
              : `${spec.label}: model confidence ${p.confidence.toFixed(2)} below threshold.`,
      relatedField: spec.label,
      severity: spec.critical ? "critical" : "non_critical",
      resolved: false,
    });
  }
  return { records, checks, exceptions };
}

export async function extractFields(
  pages: SourcePage[],
  sourceFile: string,
  specs: FieldSpec[] = IPO_FIELDS,
  opts: { model?: string; maxTokens?: number } = {}
): Promise<ExtractionResult> {
  const model = opts.model ?? configuredModel();
  const request = specs.map((s) => `- ${s.key}: ${s.label}${s.unit ? ` [unit: ${s.unit}]` : ""} (usually: ${s.hint})`).join("\n");
  const { result, costUsd, spentUsd } = await guarded(
    `extract ${specs.length} fields from ${sourceFile} (${pages.length} pages)`,
    {
      model,
      max_tokens: opts.maxTokens ?? 16000,
      system: SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Proposed) },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `<document name="${sourceFile}">\n${renderPages(pages)}\n</document>`, cache_control: { type: "ephemeral" } },
            { type: "text", text: `Extract these fields:\n${request}` },
          ],
        },
      ],
    },
    (c, p) => c.messages.parse({ ...p, output_config: { effort: "low", format: zodOutputFormat(Proposed) } })
  );
  if (result.stop_reason === "refusal" || result.stop_reason === "max_tokens" || !result.parsed_output) {
    throw new Error(`Extraction stopped early (${result.stop_reason}); nothing was accepted.`);
  }
  return { ...assemble(specs, result.parsed_output.fields, pages, sourceFile), proposals: result.parsed_output.fields, costUsd, spentUsd };
}
