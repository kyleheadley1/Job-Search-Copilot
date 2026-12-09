#!/usr/bin/env tsx
/**
 * One-time cleanup after the draft fix: finds recent stored "application" emails that are really unsent
 * Gmail drafts (labelled DRAFT) and marks them as not application mail, dismissing any action they created.
 * Read-only against Gmail. Prints ids and subjects only.
 * Usage: npm run purge:stored-drafts --workspace api -- [days=30]
 */
import { getDb, closeDb } from "../src/config/mongo.js";
import { gmailClient } from "../src/services/gmail/gmailClient.js";
import { gmailMessagesRepository } from "../src/services/gmail/gmailMessages.repository.js";

const main = async (): Promise<void> => {
  const days = Number(process.argv[2] ?? 30);
  await getDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const messages = await gmailMessagesRepository.listApplicationMessagesSince(since);
  let purged = 0;
  for (const m of messages) {
    let labels: string[];
    try {
      labels = await gmailClient.getLabelIds(m.id);
    } catch {
      continue; // deleted or unreachable: leave it alone
    }
    if (!labels.includes("DRAFT")) continue;
    await gmailMessagesRepository.setNotApplicationEmail(m.id, "unsent_draft");
    await gmailMessagesRepository.dismissAction(m.id);
    purged += 1;
    console.log(`purged draft ${m.id} | ${m.subject}`);
  }
  console.log(`checked ${messages.length} stored application emails from the last ${days} days, purged ${purged} drafts`);
  await closeDb();
  process.exit(0);
};

main().catch(async (error) => {
  console.error("purge failed:", error instanceof Error ? error.message : String(error));
  await closeDb();
  process.exit(1);
});
