// Generates a fictitious second-brain vault: every name, title and date here is invented.
// It follows the obsidian-claude-second-brain layout (root hub, area hubs, sub-hubs, `up` links)
// so tests, the dev harness and the README images never need a real vault.
//
// Deterministic: the same seed and date always give the same vault.

/** Small, fast, seedable PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADJECTIVES = [
  "Silent", "Glass", "Hollow", "Velvet", "Paper", "Amber", "Northern", "Electric", "Quiet", "Golden",
  "Distant", "Broken", "Midnight", "Copper", "Crimson", "Wandering", "Pale", "Burning", "Frozen", "Hidden",
  "Last", "Lunar", "Salt", "Iron", "Little", "Blue", "Neon", "Wild", "Slow", "Endless",
];
const NOUNS = [
  "Harbor", "Orchard", "Lantern", "River", "Engine", "Garden", "Signal", "Archive", "Tide", "Compass",
  "Mirror", "Atlas", "Meadow", "Station", "Cathedral", "Machine", "Forest", "Season", "Satellite", "Kingdom",
  "Letter", "Horizon", "Ember", "Island", "Window", "Voyage", "Echo", "Theory", "Winter", "Parade",
];
const FIRST_NAMES = [
  "Avery", "Blake", "Camila", "Dario", "Elena", "Farah", "Gus", "Hana", "Ivo", "Jade", "Kai", "Lena",
  "Milo", "Nadia", "Omar", "Priya", "Quinn", "Rafa", "Sofia", "Theo", "Uma", "Vera", "Wes", "Yara", "Zane",
];

const CS_TOPICS = [
  "Big O notation", "Hash tables", "Binary search", "Recursion", "Dynamic programming", "Graph traversal",
  "TCP handshake", "DNS resolution", "HTTP caching", "TLS basics", "Git rebase vs merge", "Docker layers",
  "Kubernetes pods", "SQL indexes", "Database normalization", "ACID transactions", "Event loop", "Promises",
  "Type inference", "Garbage collection", "Memory leaks", "Unit testing", "Property-based testing",
  "Dependency injection", "SOLID principles", "REST vs GraphQL", "WebSockets", "OAuth flows", "JWT pitfalls",
  "Regex cheatsheet", "Bash one-liners", "Vim motions", "Linux permissions", "SSH config", "Cron syntax",
  "Load balancing", "Rate limiting", "Message queues", "CAP theorem", "Consistent hashing", "Bloom filters",
  "Shaders 101", "Quaternions", "Floating point", "Unicode and UTF-8", "Concurrency vs parallelism",
  "Mutexes and semaphores", "Functional programming", "Monads in plain words", "Compilers overview",
];
const AI_TOPICS = [
  "Transformers", "Attention", "Tokenization", "Embeddings", "Vector search", "RAG pipelines",
  "Prompt patterns", "Fine-tuning", "Evaluation sets", "Agent loops", "Tool calling", "Context windows",
  "Hallucinations", "Temperature and sampling", "Model distillation", "Diffusion models", "RLHF",
  "Local models", "Quantization", "Benchmarks are noisy",
];
const WEB_TOPICS = [
  "CSS grid", "Flexbox", "Accessibility checklist", "Core web vitals", "Service workers", "React hooks",
  "Server components", "Hydration", "Form validation", "Design tokens", "Dark mode", "Responsive images",
];
const SCIENCE_TOPICS = [
  "Natural selection", "DNA replication", "Cell respiration", "Photosynthesis", "Plate tectonics",
  "Entropy", "Relativity in one page", "Quantum superposition", "Black holes", "Deep time", "The Cambrian explosion",
  "Convergent evolution", "Gut microbiome", "Circadian rhythm", "Neuroplasticity", "Dark matter",
  "The Fermi paradox", "Origin of life", "Epigenetics", "Ecosystems and trophic levels",
];
const PHILOSOPHY_TOPICS = [
  "Stoicism", "Existentialism", "The ship of Theseus", "Free will", "Utilitarianism", "Virtue ethics",
  "Absurdism", "The trolley problem", "Epistemology", "Occam's razor", "Mind-body problem", "Nihilism",
  "Social contract", "The veil of ignorance", "Pragmatism", "Phenomenology",
];
const LANGUAGE_TOPICS = [
  "French verb tenses", "French pronunciation", "Subjunctive mood", "False friends", "Spaced repetition",
  "Shadowing technique", "Gendered nouns", "Listening practice log", "Useful French phrases", "Liaison rules",
];
const RECIPES = [
  "Tomato soup", "Shakshuka", "Lentil curry", "Banana bread", "Sourdough starter", "Pancakes", "Ramen broth",
  "Guacamole", "Chili", "Roast chicken", "Pesto", "Fried rice", "Tacos al pastor", "Carbonara", "Hummus",
  "Overnight oats", "Pad thai", "Gazpacho", "Cold brew", "Margarita", "Mojito", "Old fashioned", "Negroni",
  "Paella", "Brownies", "Ceviche", "Risotto", "Falafel", "Greek salad", "Apple pie",
];
const FITNESS = [
  "Push day", "Pull day", "Leg day", "Mobility routine", "Running plan", "Deload week", "Protein targets",
  "Sleep and recovery", "Progressive overload", "Warm-up checklist", "Training log", "Stretching basics",
];
const MUSIC_PRACTICE = [
  "Piano scales", "Chord progressions", "Sight reading", "Practice schedule", "Ear training", "Metronome drills",
];
const WORK_NOTES = [
  "Onboarding checklist", "Deploy runbook", "Incident: login outage", "Incident: slow reports", "Weekly sync",
  "Quarterly goals", "Decision: move to Postgres", "Decision: monorepo", "Backup policy", "Access requests",
  "Release notes process", "Code review guide", "On-call rota", "Client feedback", "Roadmap draft",
  "Meeting: kickoff", "Meeting: retro", "Meeting: design review", "Vendor comparison", "Budget notes",
  "Server inventory", "VPN setup", "Password manager rollout", "Laptop setup", "Monitoring alerts",
  "Data retention", "API versioning", "Feature flags", "Support macros", "Postmortem template",
  "Meeting: planning", "Hiring loop", "Interview questions", "Team norms", "Tech debt list",
  "Decision: queue service", "Incident: disk full", "Migration plan", "Cost report", "SLA targets",
];
const FREELANCE = [
  "Rate card", "Proposal template", "Invoice process", "Client: bakery site", "Client: dental clinic",
  "Client: yoga studio", "Contract checklist", "Portfolio ideas", "Lead list", "Tax notes", "Time tracking",
  "Client: bike shop", "Scope creep rules", "Testimonials",
];
const CAREER = [
  "CV", "Skills matrix", "Interview prep", "Salary research", "Learning goals", "Networking log", "Past roles",
];
const PROJECTS = [
  "Habit tracker app", "Home server", "Personal website", "Budget dashboard", "Recipe scraper", "Plant watering bot",
  "Chess engine", "Photo archive", "Reading list app", "Garden planner", "Music visualizer", "Trip planner",
];
const PROJECT_PARTS = [
  "Requirements", "Architecture", "Data model", "UI sketches", "Deployment", "Bugs", "Ideas", "Changelog",
];
const PERSONAL_LISTS = ["Todo", "Wishlist", "Bucket list", "Gift ideas", "Medications", "Documents to renew"];
const MONTHS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

const snake = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @param {{ seed?: number, today?: Date | string, flaws?: boolean }} [options]
 *   flaws: adds the weak spots a real vault collects, so the synoptic view has something to review
 * @returns {{ notes: DemoNote[] }}
 *
 * @typedef {object} DemoNote
 * @property {string} path    vault-relative path, e.g. "04_knowledge/computer_science/hash_tables.md"
 * @property {string} name    file name without extension, the wikilink target
 * @property {string} title
 * @property {string} type
 * @property {string} status
 * @property {string} created  YYYY-MM-DD
 * @property {string} updated  YYYY-MM-DD
 * @property {number} mtime    last modification, ms
 * @property {string[]} up     names of the parent notes
 * @property {string[]} links  names of the notes linked from the body
 * @property {string} [summary]
 */
export function generateDemoVault({ seed = 7, today = new Date(), flaws = false } = {}) {
  const rand = mulberry32(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const now = new Date(today).getTime();
  const DAY = 86_400_000;

  /** @type {DemoNote[]} */
  const notes = [];
  const byName = new Map();
  const used = new Set();

  const fictionalTitle = () => {
    for (;;) {
      const t = `The ${pick(ADJECTIVES)} ${pick(NOUNS)}`;
      if (!used.has(snake(t))) return t;
    }
  };

  // Age skewed toward recent edits: most notes were touched in the last weeks, a long tail is old.
  const ageDays = () => Math.floor(Math.pow(rand(), 2.2) * 420);

  function add(folder, title, type, status, up, extra = {}) {
    let name = extra.name ?? snake(title);
    while (used.has(name)) name = `${name}_2`;
    used.add(name);
    const age = extra.ageDays ?? ageDays();
    const mtime = now - age * DAY - Math.floor(rand() * DAY);
    const createdAge = age + Math.floor(rand() * 200);
    const note = {
      path: `${folder ? `${folder}/` : ""}${name}.md`,
      name,
      title,
      type,
      status,
      created: isoDate(now - createdAge * DAY),
      updated: isoDate(mtime),
      mtime,
      up: up.slice(),
      links: [],
      ...(extra.summary ? { summary: extra.summary } : {}),
    };
    notes.push(note);
    byName.set(name, note);
    return note;
  }

  const hub = (folder, title, up, ageInDays) =>
    add(folder, title, "hub", "active", up, { ageDays: ageInDays, name: `hub_${snake(title)}` });
  const notesUnder = (folder, parent, titles, type, statuses) =>
    titles.map((t) => add(folder, t, type, pick(statuses), [parent.name]));

  // Root and system.
  const home = add("", "Home", "hub", "active", [], { ageDays: 0, name: "00_home" });
  add("00_system", "Vault conventions", "system", "active", [home.name]);
  add("00_system", "AI log", "log", "active", [home.name], { ageDays: 0 });

  // Inbox: unprocessed captures with no parent yet (they float outside the galaxy).
  for (let i = 0; i < 9; i++) add("01_inbox", `Capture ${pick(ADJECTIVES).toLowerCase()} ${pick(NOUNS).toLowerCase()}`, "inbox", "unprocessed", [], { ageDays: Math.floor(rand() * 10) });

  // Work.
  const work = hub("02_work", "Work", [home.name], 2);
  const acme = hub("02_work/acme_studio", "Acme Studio", [work.name], 1);
  notesUnder("02_work/acme_studio", acme, WORK_NOTES, "note", ["active", "evergreen", "draft", "done", "outdated"]);
  const freelance = hub("02_work/freelance", "Freelance", [work.name], 12);
  notesUnder("02_work/freelance", freelance, FREELANCE, "note", ["active", "draft", "done", "archived"]);
  notesUnder("02_work", work, CAREER, "note", ["active", "draft", "evergreen"]);

  // Projects: each project is its own small cluster.
  const projects = hub("03_projects", "Projects", [home.name], 3);
  for (const title of PROJECTS) {
    const project = add("03_projects", title, "project", pick(["active", "active", "paused", "done", "idea", "planned"]), [projects.name]);
    const parts = Math.floor(rand() * PROJECT_PARTS.length);
    for (let i = 0; i < parts; i++) add("03_projects", `${title} - ${PROJECT_PARTS[i]}`, "note", pick(["active", "draft", "done"]), [project.name]);
  }

  // Knowledge: the densest area.
  const knowledge = hub("04_knowledge", "Knowledge", [home.name], 1);
  const cs = hub("04_knowledge/computer_science", "Computer science", [knowledge.name], 4);
  notesUnder("04_knowledge/computer_science", cs, CS_TOPICS, "note", ["evergreen", "evergreen", "draft", "active", "outdated"]);
  const ai = hub("04_knowledge/computer_science", "AI", [cs.name], 0);
  notesUnder("04_knowledge/computer_science", ai, AI_TOPICS, "note", ["evergreen", "draft", "active"]);
  const web = hub("04_knowledge/computer_science", "Web development", [cs.name], 20);
  notesUnder("04_knowledge/computer_science", web, WEB_TOPICS, "reference", ["evergreen", "draft"]);
  const science = hub("04_knowledge/science", "Science", [knowledge.name], 30);
  notesUnder("04_knowledge/science", science, SCIENCE_TOPICS, "note", ["evergreen", "draft", "active"]);
  const philosophy = hub("04_knowledge/philosophy", "Philosophy", [knowledge.name], 45);
  notesUnder("04_knowledge/philosophy", philosophy, PHILOSOPHY_TOPICS, "note", ["evergreen", "draft"]);
  const languages = hub("04_knowledge/languages", "Languages", [knowledge.name], 9);
  notesUnder("04_knowledge/languages", languages, LANGUAGE_TOPICS, "note", ["active", "draft", "evergreen"]);
  const resources = hub("04_knowledge/resources", "Resources", [knowledge.name], 6);
  for (let i = 0; i < 34; i++) add("04_knowledge/resources", `${pick(["Talk", "Article", "Paper", "Video"])}: ${fictionalTitle().slice(4)}`, "resource", pick(["draft", "evergreen", "unprocessed"]), [resources.name]);

  // Life.
  const life = hub("05_life", "Life", [home.name], 5);
  const cooking = hub("05_life/cooking", "Cooking", [life.name], 15);
  notesUnder("05_life/cooking", cooking, RECIPES, "recipe", ["evergreen", "draft"]);
  const fitness = hub("05_life/fitness", "Fitness", [life.name], 2);
  notesUnder("05_life/fitness", fitness, FITNESS, "routine", ["active", "paused", "evergreen"]);
  const piano = hub("05_life/piano", "Piano", [life.name], 60);
  notesUnder("05_life/piano", piano, MUSIC_PRACTICE, "routine", ["active", "paused"]);

  // Media: invented titles only.
  const media = hub("06_media", "Media", [home.name], 8);
  const mediaHubs = [
    ["books", "Books", 42],
    ["films", "Films", 64],
    ["music", "Music", 52],
    ["games", "Games", 18],
  ];
  for (const [folder, title, count] of mediaHubs) {
    const h = hub(`06_media/${folder}`, title, [media.name], Math.floor(rand() * 30));
    for (let i = 0; i < count; i++) add(`06_media/${folder}`, fictionalTitle(), "review", pick(["done", "done", "active", "planned", "cancelled"]), [h.name]);
  }

  // Personal: invented people, journal and lists.
  const personal = hub("07_personal", "Personal", [home.name], 1);
  const people = hub("07_personal/people", "People", [personal.name], 7);
  notesUnder("07_personal/people", people, FIRST_NAMES, "person", ["active"]);
  const journal = hub("07_personal/journal", "Journal", [personal.name], 0);
  MONTHS.forEach((m, i) => add("07_personal/journal", `Journal 2026-${m}`, "journal", "active", [journal.name], { ageDays: (11 - i) * 30 }));
  const money = hub("07_personal/money", "Money", [personal.name], 3);
  MONTHS.forEach((m, i) => add("07_personal/money", `Money 2026-${m}`, "finance", "active", [money.name], { ageDays: (11 - i) * 30 + 2 }));
  notesUnder("07_personal", personal, PERSONAL_LISTS, "list", ["active"]);

  // Body links. Hubs list every child (that is what a hub is); other notes link mostly to their
  // own neighborhood, sometimes across the vault, and a few "classic" notes attract many links.
  const children = new Map();
  for (const n of notes) for (const p of n.up) (children.get(p) ?? children.set(p, []).get(p)).push(n.name);
  const classics = notes.filter((n) => n.status === "evergreen").filter(() => rand() < 0.12);
  const sameArea = (n) => {
    const area = n.path.split("/")[0];
    return notes.filter((m) => m.path.startsWith(`${area}/`) && m !== n);
  };
  const areaCache = new Map();
  for (const n of notes) {
    if (n.type === "hub") {
      n.links.push(...(children.get(n.name) ?? []));
      continue;
    }
    if (n.type === "inbox") {
      if (rand() < 0.5) n.links.push(pick(notes).name);
      continue;
    }
    const area = n.path.split("/")[0];
    if (!areaCache.has(area)) areaCache.set(area, sameArea(n));
    const local = areaCache.get(area);
    let k = 1;
    while (k < 9 && rand() < 0.62) k++;
    for (let i = 0; i < k; i++) {
      const r = rand();
      const target = r < 0.7 && local.length ? pick(local) : r < 0.88 || !classics.length ? pick(notes) : pick(classics);
      if (target !== n && !n.links.includes(target.name) && !n.up.includes(target.name)) n.links.push(target.name);
    }
  }

  // A project lists its parts, like a hub does.
  for (const n of notes) {
    if (n.type !== "project") continue;
    for (const part of children.get(n.name) ?? []) if (!n.links.includes(part)) n.links.push(part);
  }

  if (flaws) addFlaws();
  return { notes };

  /** What goes wrong in a vault that grows by hand. Uses no randomness: the rest stays the same. */
  function addFlaws() {
    const get = (name) => byName.get(name);
    const link = (from, to) => get(from).links.includes(to) || get(from).links.push(to);
    const extra = (folder, title, type, up) => add(folder, title, type, "active", up, { ageDays: 6 });

    // A parent and its own parent, in both orders: the second one draws the note a level too high.
    const withParts = notes.filter((n) => n.type === "project" && (children.get(n.name)?.length ?? 0) >= 4);
    for (const part of children.get(withParts[0].name).slice(0, 3)) get(part).up = [withParts[0].name, projects.name];
    for (const part of children.get(withParts[1].name).slice(0, 2)) get(part).up = [projects.name, withParts[1].name];
    for (const project of withParts.slice(0, 2)) for (const part of children.get(project.name)) link(projects.name, part);

    // Notes their hub forgot to list.
    for (const forgotten of ["quantization", "rlhf"]) ai.links = ai.links.filter((l) => l !== forgotten);
    philosophy.links = philosophy.links.filter((l) => l !== "pragmatism");

    // Hubs created before there was anything to put in them.
    const travel = hub("05_life/travel", "Travel", [life.name], 90);
    link(life.name, travel.name);
    link(travel.name, extra("05_life/travel", "Packing list", "list", [travel.name]).name);
    link(media.name, hub("06_media/podcasts", "Podcasts", [media.name], 90).name);

    // A renamed parent, and a note nobody filed.
    extra("06_media", "Reading challenge", "list", ["hub_reading"]);
    extra("04_knowledge", "Questions to look up", "note", []);

    // Notes that do belong to two places.
    const seconds = [["ear_training", "hub_music"], ["chord_progressions", "hub_music"], ["tax_notes", "hub_money"], ["protein_targets", "hub_cooking"]];
    for (const [name, second] of seconds) {
      get(name).up.push(second);
      link(second, name);
    }

    // A work note whose links are all about something else.
    get("budget_notes").links = ["money_2026_01", "money_2026_02", "money_2026_03", "money_2026_04", "wishlist"];
  }
}

/** Renders a demo note as Markdown with the template's frontmatter. */
export function demoNoteToMarkdown(note) {
  const yaml = [
    "---",
    `title: ${JSON.stringify(note.title)}`,
    `type: ${note.type}`,
    `status: ${note.status}`,
    "author: human",
    `created: ${note.created}`,
    `updated: ${note.updated}`,
    ...(note.summary ? [`summary: ${JSON.stringify(note.summary)}`] : []),
    note.up.length ? "up:" : "up: []",
    ...note.up.map((u) => `  - "[[${u}]]"`),
    "---",
  ];
  const body = [`# ${note.title}`, ""];
  if (note.type === "hub") {
    body.push("## Notes", "", ...note.links.map((l) => `- [[${l}]]`));
  } else {
    body.push("A fictitious note generated for the Vaultscapes demo vault.");
    if (note.links.length) body.push("", `Related: ${note.links.map((l) => `[[${l}]]`).join(", ")}.`);
  }
  return `${yaml.join("\n")}\n\n${body.join("\n")}\n`;
}

/**
 * Converts demo notes to the plugin's input, resolving note names to paths the way Obsidian's
 * metadata cache would.
 */
export function demoVaultNotes(notes) {
  const pathOf = new Map(notes.map((n) => [n.name, n.path]));
  const resolve = (names) => names.map((n) => pathOf.get(n)).filter(Boolean);
  return notes.map((n) => ({
    path: n.path,
    title: n.title,
    type: n.type,
    status: n.status,
    up: resolve(n.up),
    brokenUp: n.up.filter((name) => !pathOf.has(name)),
    links: resolve(n.links),
    mtime: n.mtime,
  }));
}
