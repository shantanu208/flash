export const DEFAULT_CATEGORIES = ['Programming', 'Science', 'General Knowledge'];

export const STARTER_FLASHCARDS = [
  {
    category: 'Programming',
    question: 'What is the difference between a list and a tuple in Python?',
    answer:
      'A list is mutable (elements can be added, removed, or changed) using square brackets [], whereas a tuple is immutable after creation using parentheses ().',
  },
  {
    category: 'Programming',
    question: 'How does HTTP status code 401 differ from 403?',
    answer:
      '401 Unauthorized means valid authentication credentials are missing, while 403 Forbidden means the server understands the identity but refuses permission.',
  },
  {
    category: 'Science',
    question: 'What is the primary role of mitochondria in eukaryotic cells?',
    answer:
      "Mitochondria generate most of the cell's adenosine triphosphate (ATP) through cellular respiration, powering biochemical processes.",
  },
  {
    category: 'Science',
    question: "What does Newton's Second Law of Motion state?",
    answer:
      'Net force equals mass multiplied by acceleration (F = m * a). Acceleration scales directly with net force and inversely with object mass.',
  },
  {
    category: 'General Knowledge',
    question: 'Why is active recall more effective than passive rereading for exams?',
    answer:
      'Active recall forces the brain to retrieve concepts from memory without cues, strengthening neural pathways and revealing knowledge gaps immediately.',
  },
  {
    category: 'General Knowledge',
    question: 'What is the spacing effect in cognitive psychology?',
    answer:
      'Long-term retention improves substantially when study sessions are distributed over spaced intervals instead of crammed into one session.',
  },
];

export const HOME_PREVIEW_CARDS = [
  {
    category: 'Programming',
    question: 'What time complexity does binary search achieve on a sorted array?',
    answer: 'O(log n) — each comparison halves the remaining search interval.',
  },
  {
    category: 'Science',
    question: "Which gas makes up roughly 78% of Earth's atmosphere?",
    answer: 'Nitrogen (N2), followed by Oxygen (O2) at approximately 21%.',
  },
  {
    category: 'General Knowledge',
    question: 'What is the Pomodoro Technique?',
    answer: 'A time-management method alternating 25-minute focused study sprints with 5-minute breaks.',
  },
];

const USERS_KEY = 'flashmind_users_v1';
const CARDS_KEY = 'flashmind_cards_by_user_v1';
const SESSION_KEY = 'flashmind_current_user_id_v1';
const PREFS_KEY = 'flashmind_prefs_v1';

export const DEMO_EMAIL = 'demo@flashmind.app';
export const DEMO_PASSWORD = 'DemoPass123!';

function generateId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function hashPassword(password, salt) {
  const input = `${salt}::${password}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  return `${salt}$${hex}`;
}

function createPasswordHash(password) {
  const salt = Math.random().toString(36).slice(2, 10);
  return hashPassword(password, salt);
}

function verifyPassword(password, storedHash) {
  const [salt] = String(storedHash || '').split('$');
  if (!salt) return false;
  return hashPassword(password, salt) === storedHash;
}

function readUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function readCardsMap() {
  try {
    const raw = localStorage.getItem(CARDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCardsMap(map) {
  localStorage.setItem(CARDS_KEY, JSON.stringify(map));
}

function seedStarterCardsForUser(userId) {
  const map = readCardsMap();
  const now = new Date().toISOString();
  map[userId] = STARTER_FLASHCARDS.map((card) => ({
    id: generateId('card'),
    question: card.question,
    answer: card.answer,
    category: card.category,
    isMastered: false,
    createdAt: now,
    updatedAt: now,
  }));
  writeCardsMap(map);
}

export function getPreferences() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      autoShuffle: Boolean(parsed.autoShuffle),
      soundEnabled: parsed.soundEnabled !== false, // default true
    };
  } catch {
    return { theme: 'light', autoShuffle: false, soundEnabled: true };
  }
}

export function savePreferences(partial) {
  const current = getPreferences();
  const next = { ...current, ...partial };
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

export function ensureDemoAccount() {
  const users = readUsers();
  const existing = users.find((u) => u.email === DEMO_EMAIL);
  if (existing) {
    const map = readCardsMap();
    if (!Array.isArray(map[existing.id])) {
      seedStarterCardsForUser(existing.id);
    }
    return existing;
  }

  const now = new Date().toISOString();
  const demoUser = {
    id: generateId('user'),
    fullName: 'Demo Student',
    email: DEMO_EMAIL,
    bio: 'Preparing for Computer Science & Science exams using active recall.',
    passwordHash: createPasswordHash(DEMO_PASSWORD),
    createdAt: now,
  };
  users.push(demoUser);
  writeUsers(users);
  seedStarterCardsForUser(demoUser.id);
  return demoUser;
}

export function getCurrentUser() {
  const userId = localStorage.getItem(SESSION_KEY);
  if (!userId) return null;
  const users = readUsers();
  const found = users.find((u) => u.id === userId) || null;
  if (!found) {
    localStorage.removeItem(SESSION_KEY);
  }
  return found;
}

export function logoutUser() {
  localStorage.removeItem(SESSION_KEY);
}

export function registerUser({ fullName, email, bio, password }) {
  const cleanName = String(fullName || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanBio = String(bio || '').trim();
  const rawPass = String(password || '');

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, error: 'Full Name must be between 2 and 100 characters.' };
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail) || cleanEmail.length > 150) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (cleanBio.length > 300) {
    return { ok: false, error: 'Study Goal / Bio cannot exceed 300 characters.' };
  }
  if (rawPass.length < 6 || rawPass.length > 128) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }

  const users = readUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    return { ok: false, error: 'An account with this email already exists. Please log in instead.' };
  }

  const now = new Date().toISOString();
  const newUser = {
    id: generateId('user'),
    fullName: cleanName,
    email: cleanEmail,
    bio: cleanBio,
    passwordHash: createPasswordHash(rawPass),
    createdAt: now,
  };

  users.push(newUser);
  writeUsers(users);
  seedStarterCardsForUser(newUser.id);
  localStorage.setItem(SESSION_KEY, newUser.id);

  return { ok: true, user: newUser };
}

export function authenticateUser(emailInput, password) {
  ensureDemoAccount();
  const email = String(emailInput || '').trim().toLowerCase();
  if (!email || !password) {
    return { ok: false, error: 'Please enter both your email address and password.' };
  }

  const users = readUsers();
  const user = users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { ok: false, error: 'Invalid email or password. Please check your credentials and try again.' };
  }

  localStorage.setItem(SESSION_KEY, user.id);
  return { ok: true, user };
}

export function loginDemoUser() {
  const demo = ensureDemoAccount();
  localStorage.setItem(SESSION_KEY, demo.id);
  return demo;
}

export function updateUserProfile(userId, { fullName, bio }) {
  const cleanName = String(fullName || '').trim();
  const cleanBio = String(bio || '').trim();

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, error: 'Full Name must be between 2 and 100 characters.' };
  }
  if (cleanBio.length > 300) {
    return { ok: false, error: 'Study Goal / Bio cannot exceed 300 characters.' };
  }

  const users = readUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    return { ok: false, error: 'Account not found.' };
  }

  users[idx] = { ...users[idx], fullName: cleanName, bio: cleanBio };
  writeUsers(users);
  return { ok: true, user: users[idx] };
}

export function changeUserPassword(userId, { currentPassword, newPassword, confirmPassword }) {
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    return { ok: false, error: 'Account not found.' };
  }

  if (!verifyPassword(currentPassword, users[idx].passwordHash)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  if (String(newPassword || '').length < 6 || String(newPassword || '').length > 128) {
    return { ok: false, error: 'New password must be at least 6 characters long.' };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, error: 'New password and confirmation do not match.' };
  }

  users[idx] = { ...users[idx], passwordHash: createPasswordHash(newPassword) };
  writeUsers(users);
  return { ok: true };
}

export function getUserDeck(userId, categoryFilter = 'All', searchQuery = '') {
  const map = readCardsMap();
  const allCards = Array.isArray(map[userId]) ? map[userId] : [];

  const seen = new Set(DEFAULT_CATEGORIES);
  const custom = [];
  for (const card of allCards) {
    const cat = card.category.trim();
    if (cat && !seen.has(cat)) {
      seen.add(cat);
      custom.push(cat);
    }
  }
  custom.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const categories = [...DEFAULT_CATEGORIES, ...custom];

  let filtered =
    categoryFilter && categoryFilter !== 'All'
      ? allCards.filter((c) => c.category === categoryFilter)
      : allCards.slice();

  const q = String(searchQuery || '').trim().toLowerCase();
  if (q) {
    filtered = filtered.filter(
      (c) =>
        c.question.toLowerCase().includes(q) ||
        c.answer.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }

  const total = allCards.length;
  const mastered = allCards.filter((c) => c.isMastered).length;
  const masteryPercent = total > 0 ? Math.round((mastered / total) * 100) : 0;

  return {
    cards: filtered,
    categories,
    stats: { total, mastered, masteryPercent },
  };
}

export function createFlashcard(userId, { question, answer, category }) {
  const cleanQ = String(question || '').trim();
  const cleanA = String(answer || '').trim();
  const cleanC = String(category || 'General Knowledge').trim() || 'General Knowledge';

  if (!cleanQ || cleanQ.length > 500) {
    return { ok: false, error: 'Question is required and must be 500 characters or fewer.' };
  }
  if (!cleanA || cleanA.length > 1000) {
    return { ok: false, error: 'Answer is required and must be 1000 characters or fewer.' };
  }
  if (!cleanC || cleanC.length > 60) {
    return { ok: false, error: 'Category is required and must be 60 characters or fewer.' };
  }

  const now = new Date().toISOString();
  const card = {
    id: generateId('card'),
    question: cleanQ,
    answer: cleanA,
    category: cleanC,
    isMastered: false,
    createdAt: now,
    updatedAt: now,
  };

  const map = readCardsMap();
  const list = Array.isArray(map[userId]) ? map[userId] : [];
  list.push(card);
  map[userId] = list;
  writeCardsMap(map);

  return { ok: true, card };
}

export function updateFlashcard(userId, cardId, { question, answer, category }) {
  const cleanQ = String(question || '').trim();
  const cleanA = String(answer || '').trim();
  const cleanC = String(category || 'General Knowledge').trim() || 'General Knowledge';

  if (!cleanQ || cleanQ.length > 500) {
    return { ok: false, error: 'Question is required and must be 500 characters or fewer.' };
  }
  if (!cleanA || cleanA.length > 1000) {
    return { ok: false, error: 'Answer is required and must be 1000 characters or fewer.' };
  }
  if (!cleanC || cleanC.length > 60) {
    return { ok: false, error: 'Category is required and must be 60 characters or fewer.' };
  }

  const map = readCardsMap();
  const list = Array.isArray(map[userId]) ? map[userId] : [];
  const idx = list.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    return { ok: false, error: 'Flashcard not found.' };
  }

  list[idx] = {
    ...list[idx],
    question: cleanQ,
    answer: cleanA,
    category: cleanC,
    updatedAt: new Date().toISOString(),
  };
  map[userId] = list;
  writeCardsMap(map);
  return { ok: true, card: list[idx] };
}

export function toggleFlashcardMastered(userId, cardId) {
  const map = readCardsMap();
  const list = Array.isArray(map[userId]) ? map[userId] : [];
  const idx = list.findIndex((c) => c.id === cardId);
  if (idx === -1) return null;

  list[idx] = {
    ...list[idx],
    isMastered: !list[idx].isMastered,
    updatedAt: new Date().toISOString(),
  };
  map[userId] = list;
  writeCardsMap(map);
  return list[idx];
}

export function deleteFlashcard(userId, cardId) {
  const map = readCardsMap();
  const list = Array.isArray(map[userId]) ? map[userId] : [];
  const next = list.filter((c) => c.id !== cardId);
  if (next.length === list.length) return false;
  map[userId] = next;
  writeCardsMap(map);
  return true;
}

export function getProfileStats(userId) {
  const map = readCardsMap();
  const allCards = Array.isArray(map[userId]) ? map[userId] : [];
  const total = allCards.length;
  const mastered = allCards.filter((c) => c.isMastered).length;
  const masteryPercent = total > 0 ? Math.round((mastered / total) * 100) : 0;

  const grouped = new Map();
  for (const card of allCards) {
    const entry = grouped.get(card.category) || { total: 0, mastered: 0 };
    entry.total += 1;
    if (card.isMastered) entry.mastered += 1;
    grouped.set(card.category, entry);
  }

  const breakdown = Array.from(grouped.entries())
    .map(([category, counts]) => ({
      category,
      total: counts.total,
      mastered: counts.mastered,
      percent: counts.total > 0 ? Math.round((counts.mastered / counts.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  return {
    stats: { total, mastered, masteryPercent },
    breakdown,
  };
}
