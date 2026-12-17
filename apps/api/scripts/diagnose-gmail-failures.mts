#!/usr/bin/env tsx
/**
 * Finds recent emails whose classification failed (llmSucceeded: false), re-fetches each from Gmail,
 * re-runs the classifier and prints why it failed. Prints ids, dates, senders, subjects and the
 * failure reason only, never email bodies. Does not change any stored data.
 * Usage: npm run diagnose:gmail-failures --workspace api -- [days=7]
 */
import { getDb, closeDb } from "../src/config/mongo.js";
import { gmailClient } from "../src/services/gmail/gmailClient.js";
import { classifyEmailWithLlm } from "../src/services/gmail/gmailClassifier.js";
import { responsesClient } from "../src/services/llm/responsesClient.js";

const main = async (): Promise<void> => {
  const days = Number(process.argv[2] ?? 7);
  const db = await getDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const failed = await db
    .collection("gmail_messages")
    .find({ llmSucceeded: false, date: { $gte: since } }, { projection: { _id: 1, date: 1, from: 1, subject: 1 } })
    .sort({ date: -1 })
    .toArray();
  console.log(`${failed.length} failed classification(s) in the last ${days} days`);

  let lastDiag: unknown = null;
  const original = responsesClient.runStructured.bind(responsesClient);
  (responsesClient as unknown as { runStructured: typeof original }).runStructured = async (req) => {
    const out = await original(req);
    lastDiag = out.diagnostics;
    return out;
  };

  for (const m of failed) {
    console.log(`\n${m._id} | ${m.date} | ${m.from} | ${m.subject}`);
    try {
      const email = await gmailClient.getMessage(String(m._id));
      console.log(`  body chars: ${email.body.length}, labels: ${(email.labelIds ?? []).join(",")}`);
      const r = await classifyEmailWithLlm(email);
      console.log(`  retry succeeded: ${r.llmSucceeded}`);
      console.log(`  diagnostics: ${JSON.stringify(lastDiag)}`);
      if (r.llmSucceeded) console.log(`  classified as: ${r.classification.eventType} (${r.classification.company ?? "?"})`);
    } catch (error) {
      console.log(`  fetch/classify threw: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await closeDb();
  process.exit(0);
};

main().catch(async (error) => {
  console.error("diagnose failed:", error instanceof Error ? error.message : String(error));
  await closeDb();
  process.exit(1);
});
