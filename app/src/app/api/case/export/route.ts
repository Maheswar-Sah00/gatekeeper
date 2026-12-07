// GET /api/case/export?kind=working|note|audit
// The draft always generates (gaps marked); the recommendation appears only after approval.
import { Packer } from "docx";
import { gate, metricsFor } from "@/lib/case/case";
import { loadCase } from "@/lib/case/store";
import { riskChecklist } from "@/lib/case/risk-checklist";
import { buildIpoWorkingWorkbook } from "@/lib/templates/ipo-working";
import { buildIcNoteDocument } from "@/lib/templates/ic-note";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind");
  const s = loadCase();
  const g = gate(s);
  const base = {
    issuerName: s.issuerName,
    referenceCase: `${s.issuerName} — ${s.sourceFile}`,
    generatedAt: new Date().toISOString(),
    extractedFields: s.fields.map((f) => f.record),
    calculatedMetrics: metricsFor(s),
    complianceTests: g.checks,
  };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "");

  if (kind === "working") {
    const wb = await buildIpoWorkingWorkbook({ ...base, exceptions: s.exceptions });
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return new Response(buf, {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="IPO_Working_${stamp}.xlsx"`,
      },
    });
  }
  if (kind === "note") {
    const approved = s.approval && g.canGenerate;
    const doc = buildIcNoteDocument({
      ...base,
      reviewerName: approved ? s.approval!.reviewer : null,
      executiveSummary: `Draft prepared from ${s.sourceFile}. ${s.fields.filter((f) => f.record.validationStatus === "verified").length} of ${s.fields.length} fields verified against the cited page; ${g.openExceptions} exception(s) open.`,
      strengths: [],
      risks: riskChecklist(s)
        .filter((r) => r.triggered)
        .map((r) => ({ text: `${r.check}: ${r.text}`, sourceCitation: r.sourceCitation, potentialImpactCr: null })),
      recommendation: approved ? s.approval!.recommendation : null,
    });
    const buf = await Packer.toBuffer(doc);
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename="IC_Note_${approved ? "APPROVED" : "DRAFT"}_${stamp}.docx"`,
      },
    });
  }
  if (kind === "audit") {
    return new Response(JSON.stringify({ chainIntact: g.chainBrokenAt === null, events: s.audit }, null, 2), {
      headers: { "content-type": "application/json", "content-disposition": `attachment; filename="audit_${stamp}.json"` },
    });
  }
  return new Response("kind must be working, note or audit", { status: 400 });
}
