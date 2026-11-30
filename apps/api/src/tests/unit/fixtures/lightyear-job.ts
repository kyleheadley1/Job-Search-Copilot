export const REQ =
  "Proficiency in a modern frontend framework (React, Vue, etc.) and a server-side language (Python, Node, etc.)";

export const storedJob = {
  company: "Lightyear",
  title: "Software Engineer",
  location: "remote",
  remoteType: "remote",
  stack: ["React", "AWS", "Docker", "Python", "Node", "Vue", "SQL databases", "Node.js"],
  requiredSkills: ["Node.js", "React", "Python"],
  preferredSkills: ["Experience deploying AI/ML into production code", "AWS"],
  responsibilities: [
    "Build and ship full-stack features end-to-end, from API design to UI, that improve the telecom lifecycle for enterprise IT teams",
  ],
  requirements: [
    "2+ years of professional software engineering experience",
    REQ,
    "Comfortable with SQL databases, Docker, and cloud infrastructure (AWS preferred)",
  ],
  skillTags: [
    { term: "React", sourceQuote: `- ${REQ}`, strength: "REQUIRED" },
    { term: "Python", sourceQuote: `- ${REQ}`, strength: "REQUIRED" },
    { term: "Node", sourceQuote: `- ${REQ}`, strength: "REQUIRED" },
    { term: "Vue", sourceQuote: `- ${REQ}`, strength: "REQUIRED" },
  ],
  rawText: `Software Engineer\n\nYou'll work within (and help influence) our tech stack which utilizes a React front-end, a Django Rest Framework back-end, a Postgres database, and hosting on AWS.\n\nRequirements:\n\n - 2+ years of professional software engineering experience\n\n - ${REQ}\n\n - Comfortable with SQL databases, Docker, and cloud infrastructure (AWS preferred)`,
};
