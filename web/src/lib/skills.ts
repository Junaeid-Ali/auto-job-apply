// A dictionary of common skills used for resume parsing and job matching
// when no AI key is set. Aliases map to one canonical name.

const SKILL_GROUPS: Record<string, string[]> = {
  // Programming & web
  JavaScript: ["javascript", "js", "es6"],
  TypeScript: ["typescript", "ts"],
  Python: ["python"],
  Java: ["java"],
  "C#": ["c#", "csharp", ".net", "dotnet", "asp.net"],
  "C++": ["c++", "cpp"],
  C: ["c programming", "ansi c"],
  PHP: ["php"],
  Laravel: ["laravel"],
  Go: ["golang", "go lang"],
  Rust: ["rust"],
  Kotlin: ["kotlin"],
  Swift: ["swift"],
  Dart: ["dart"],
  Flutter: ["flutter"],
  Ruby: ["ruby", "rails", "ruby on rails"],
  React: ["react", "reactjs", "react.js"],
  "React Native": ["react native"],
  "Next.js": ["next.js", "nextjs"],
  "Vue.js": ["vue", "vuejs", "vue.js", "nuxt"],
  Angular: ["angular", "angularjs"],
  "Node.js": ["node", "nodejs", "node.js", "express", "expressjs", "nestjs"],
  Django: ["django"],
  Flask: ["flask"],
  FastAPI: ["fastapi"],
  Spring: ["spring", "spring boot", "springboot"],
  HTML: ["html", "html5"],
  CSS: ["css", "css3", "sass", "scss", "tailwind", "bootstrap"],
  WordPress: ["wordpress"],
  Android: ["android"],
  iOS: ["ios"],
  // Data & AI
  SQL: ["sql", "mysql", "postgresql", "postgres", "sql server", "oracle db", "sqlite"],
  MongoDB: ["mongodb", "mongo"],
  Redis: ["redis"],
  "Machine Learning": ["machine learning", "ml", "scikit-learn", "sklearn"],
  "Deep Learning": ["deep learning", "tensorflow", "pytorch", "keras"],
  "Data Analysis": ["data analysis", "data analytics", "pandas", "numpy"],
  "Power BI": ["power bi", "powerbi"],
  Tableau: ["tableau"],
  Excel: ["excel", "ms excel", "microsoft excel", "spreadsheet"],
  "LLM / Generative AI": ["llm", "generative ai", "genai", "prompt engineering", "langchain", "rag"],
  // Cloud & devops
  AWS: ["aws", "amazon web services", "ec2", "s3", "lambda"],
  Azure: ["azure"],
  GCP: ["gcp", "google cloud"],
  Docker: ["docker"],
  Kubernetes: ["kubernetes", "k8s"],
  "CI/CD": ["ci/cd", "jenkins", "github actions", "gitlab ci"],
  Linux: ["linux", "ubuntu", "bash", "shell scripting"],
  Git: ["git", "github", "gitlab"],
  "REST API": ["rest", "rest api", "restful", "api development"],
  GraphQL: ["graphql"],
  Testing: ["testing", "jest", "cypress", "selenium", "qa", "quality assurance", "unit testing"],
  Networking: ["networking", "ccna", "tcp/ip", "network administration"],
  Cybersecurity: ["cybersecurity", "cyber security", "information security", "penetration testing"],
  // Design
  Figma: ["figma"],
  "UI/UX": ["ui/ux", "ux", "ui design", "user experience", "user interface"],
  Photoshop: ["photoshop", "adobe photoshop"],
  Illustrator: ["illustrator", "adobe illustrator"],
  "Graphic Design": ["graphic design", "graphics design"],
  "Video Editing": ["video editing", "premiere pro", "after effects"],
  // Business
  "Digital Marketing": ["digital marketing", "online marketing", "social media marketing", "facebook ads", "google ads"],
  SEO: ["seo", "search engine optimization"],
  "Content Writing": ["content writing", "copywriting", "blog writing"],
  Sales: ["sales", "business development", "b2b sales"],
  Marketing: ["marketing", "brand management"],
  Accounting: ["accounting", "bookkeeping", "tally", "quickbooks", "ifrs"],
  Finance: ["finance", "financial analysis", "budgeting"],
  "Human Resources": ["human resources", "hr", "recruitment", "talent acquisition"],
  "Customer Service": ["customer service", "customer support", "call center"],
  "Project Management": ["project management", "pmp", "agile", "scrum", "jira"],
  "Supply Chain": ["supply chain", "procurement", "logistics", "inventory"],
  Communication: ["communication", "presentation", "public speaking"],
  Leadership: ["leadership", "team management", "team lead"],
  English: ["english", "ielts"],
  Bangla: ["bangla", "bengali"],
  "MS Office": ["ms office", "microsoft office", "ms word", "powerpoint"],
  AutoCAD: ["autocad"],
  "Electrical Engineering": ["electrical engineering", "eee"],
  "Civil Engineering": ["civil engineering"],
  Textile: ["textile", "garments", "merchandising", "apparel"],
};

const ALIASES: Array<[RegExp, string]> = [];
for (const [canon, aliases] of Object.entries(SKILL_GROUPS)) {
  for (const a of [canon.toLowerCase(), ...aliases]) {
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // word-ish boundaries that also work for c#, c++, .net, node.js
    ALIASES.push([new RegExp(`(^|[^a-z0-9+#.])${esc}(?=$|[^a-z0-9+#])`, "i"), canon]);
  }
}

export const ALL_SKILLS = Object.keys(SKILL_GROUPS);

export function extractSkills(text: string): string[] {
  const found = new Set<string>();
  const t = " " + text.toLowerCase() + " ";
  for (const [re, canon] of ALIASES) {
    // "go" and "c" are too ambiguous as plain words: only match their explicit aliases
    if (re.test(t)) found.add(canon);
  }
  return Array.from(found);
}

export function normalizeSkill(s: string): string {
  const hit = extractSkills(s);
  return hit[0] ?? s.trim();
}
