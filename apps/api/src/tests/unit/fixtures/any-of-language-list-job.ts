export const LINE =
  "2+ years experience in Software Engineering, Computer Science, or related technical discipline with proven experience maintaining production software coding in languages including, but not limited to, C, C++, C#, Java, JavaScript, Go, Ruby, Rust, or Python";

export const job = {
  company: "Octoforge",
  title: "Software Engineer II",
  location: "Remote, United States",
  remoteType: "remote",
  stack: ["C", "Java", "JavaScript", "Go", "Ruby", "Rust", "Python", "React.js", "Git", "CI/CD"],
  requiredSkills: [LINE, "JavaScript", "React", "Python", "Go", "Java"],
  preferredSkills: ["Experience using front-end frameworks like React.js", "Understanding of REST principles and experience with backend APIs"],
  domainTags: ["MCP Platform", "AI", "agents"],
  responsibilities: ["Design and implement APIs to facilitate seamless integration between software components."],
  requirements: [LINE, "OR Bachelor's Degree in Computer Science or related field", "OR equivalent experience."],
  rawText: `Software Engineer II, MCP Core team.\nRequired Qualifications\n${LINE}\nOR equivalent experience.`,
};

export const HTML_REQ =
  '<p style="margin: 0px;"><strong>Required Qualifications</strong></p><ul><li>2+ years experience in Software Engineering, Computer Science, or related technical discipline with proven experience maintaining production software coding in languages including, but not limited to, C, C++, C#, Java, JavaScript, Go, Ruby, Rust, or Python&nbsp;<ul><li>OR Associate&rsquo;s Degree in Computer Science, Electrical Engineering, Electronics Engineering, Math, Physics, Computer Engineering, Computer Science, or related field AND 1+ year(s) experience</li><li>OR Bachelor\'s Degree in Computer Science or related field&nbsp;</li><li>OR equivalent experience.&nbsp;</li></ul></li></ul><p style="margin: 0px;"><strong>Preferred Qualifications</strong></p><ul><li>Experience with Git and Octoforge</li><li>Experience using front-end frameworks like React.js</li></ul>';

export const storedJob = {
  ...job,
  stack: ["C", "Java", "JavaScript", "Go", "Ruby", "Rust", "Python", "React.js", "Git", "Octoforge", "Azure", "CI/CD", "React", LINE],
  requirements: [LINE, "OR Associate's Degree in Computer Science ... AND 1+ year(s) experience", "OR Bachelor's Degree in Computer Science or related field", "OR equivalent experience.", HTML_REQ],
  skillTags: ["C", "Java", "JavaScript", "Go", "Ruby", "Rust", "Python"].map((term) => ({
    term,
    sourceQuote: HTML_REQ.slice(0, 240),
    strength: "REQUIRED",
  })),
  rawText: `Job Details\nSoftware Engineer II\nQualifications\n${HTML_REQ}`,
};

