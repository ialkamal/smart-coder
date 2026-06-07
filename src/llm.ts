import OpenAI from "openai";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey)
  console.warn("OPENAI_API_KEY not set — LLM calls will fail until provided");

const MODEL = process.env.OPENAI_MODEL || "gpt-5.5";
const client = new OpenAI({ apiKey });

function buildPrompt(findings: any, maxFiles = 20) {
  const summary =
    findings.byLanguage ||
    findings.summary?.byLanguage ||
    findings.summary ||
    findings;
  const files = findings.files || findings.summary?.files || [];

  const topFiles =
    files
      .slice(0, maxFiles)
      .map((f: any, i: number) => {
        return `${i + 1}. ${f.path} — ${f.language} — ${f.lines} lines — functions:${f.functions} — maxFnLines:${f.maxFunctionLines} — complexity:${f.complexityEstimate}`;
      })
      .join("\n") || "No files available.";

  const linters = findings.linters || {};
  const lintSummary =
    Object.keys(linters)
      .reduce((acc: string[], k) => {
        const v = linters[k];
        if (!v) return acc;
        if (Array.isArray(v)) acc.push(`${k}: ${v.length} issues`);
        else if (v.error) acc.push(`${k}: error: ${v.error}`);
        else if (typeof v === "object")
          acc.push(`${k}: ${JSON.stringify(v).slice(0, 200)}`);
        return acc;
      }, [])
      .join("\n") || "No linter results.";

  return `You are an expert senior code-reviewer. Produce a concise, actionable review (Markdown) covering: Readability, Structure, Maintainability, Risks, and Specific Suggestions. Prioritize the top 10 issues. Use file references from the provided top files list when relevant.

REPO SUMMARY:
${JSON.stringify(summary, null, 2)}

TOP FILES (showing up to ${maxFiles}):
${topFiles}

LINTER SUMMARY:
${lintSummary}

Do NOT ask for more information. Keep the review under 700 words and use clear headings.`;
}

function extractReviewText(resp: any) {
  if (!resp) return "";

  // Responses API shorthand
  if (typeof resp.output_text === "string" && resp.output_text.trim())
    return resp.output_text.trim();

  const chatText = resp.choices?.[0]?.message?.content;
  if (typeof chatText === "string" && chatText.trim()) return chatText.trim();

  const deltaText = resp.choices?.[0]?.delta?.content;
  if (typeof deltaText === "string" && deltaText.trim())
    return deltaText.trim();

  const contentArray = Array.isArray(resp.output)
    ? resp.output.flatMap((outputItem: any) => {
        const content = outputItem?.content;
        if (Array.isArray(content)) return content;
        return [];
      })
    : [];

  const responseText = contentArray
    .map((item: any) => {
      if (typeof item === "string") return item;
      if (item?.type === "output_text" && typeof item.text === "string")
        return item.text;
      if (item?.type === "output_text" && Array.isArray(item.text))
        return item.text.join("");
      return "";
    })
    .filter(Boolean)
    .join("");

  if (typeof responseText === "string" && responseText.trim())
    return responseText.trim();
  return "";
}

export async function generateReview(findings: any) {
  // Try with progressively smaller file lists if the model complains about context length.
  const attemptFileCounts = [30, 20, 10, 5, 0];
  let lastError: any = null;

  for (const count of attemptFileCounts) {
    const prompt = buildPrompt(findings, count);
    try {
      const resp = await (client as any).responses.create({
        model: MODEL,
        instructions:
          "You are a senior engineering reviewer. Keep output concise and actionable.",
        input: prompt,
        max_output_tokens: 700,
      });
      const text = extractReviewText(resp);
      if (text) return text;
      // if no text, continue retrying with smaller file batches once before failing
      lastError = new Error(`empty response from ${MODEL}`);
      continue;
    } catch (e: any) {
      lastError = e;
      const msg = String(e?.message || e);
      // Detect context-length errors and retry with smaller payload
      if (
        msg.toLowerCase().includes("context") ||
        msg.toLowerCase().includes("maximum") ||
        msg.toLowerCase().includes("tokens")
      ) {
        continue;
      }
      return `LLM error: ${msg}`;
    }
  }

  return `LLM error: ${String(lastError?.message || lastError)}`;
}
