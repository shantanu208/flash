import {
  DEFAULT_CATEGORIES,
  HOME_PREVIEW_CARDS,
  authenticateUser,
  changeUserPassword,
  createFlashcard,
  deleteFlashcard,
  ensureDemoAccount,
  getCurrentUser,
  getPreferences,
  getProfileStats,
  getUserDeck,
  loginDemoUser,
  logoutUser,
  registerUser,
  savePreferences,
  toggleFlashcardMastered,
  updateFlashcard,
  updateUserProfile,
} from './storage.js';
import {
  playFlipSound,
  playMasteredSound,
  playQuizCompleteSound,
  playQuizCorrectSound,
  playStepSound,
  playTickSound,
} from './sound.js';

const QUIZ_SECONDS = 15;

const state = {
  route: 'home',
  prefs: getPreferences(),
  flash: null, // { type: 'success' | 'danger' | 'info' | 'warning', text: string }
  homePreviewIndex: 0,
  homePreviewFlipped: false,

  // Dashboard state
  categoryFilter: 'All',
  searchQuery: '',
  deckCards: [],
  categories: [...DEFAULT_CATEGORIES],
  stats: { total: 0, mastered: 0, masteryPercent: 0 },
  currentIndex: 0,
  isFlipped: false,
  editingCardId: null,
  deletingCardId: null,

  // 15s Timed Quiz state
  quizActive: false,
  quizSummary: null, // { score, total, timeouts, accuracy }
  quizIndex: 0,
  quizScore: 0,
  quizTimeouts: 0,
  quizSecondsLeft: QUIZ_SECONDS,
  quizTimerId: null,
  quizAdvanceTimeoutId: null,
  quizLocked: false,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(iso) {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(iso);
  }
}

function shuffleCopy(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-bs-theme', resolved);
}

function setFlash(type, text) {
  state.flash = { type, text };
}

function consumeFlash() {
  const current = state.flash;
  state.flash = null;
  return current;
}

function clearQuizTimers() {
  if (state.quizTimerId !== null) {
    window.clearInterval(state.quizTimerId);
    state.quizTimerId = null;
  }
  if (state.quizAdvanceTimeoutId !== null) {
    window.clearTimeout(state.quizAdvanceTimeoutId);
    state.quizAdvanceTimeoutId = null;
  }
}

function cleanupModals() {
  const bs = window.bootstrap;
  document.querySelectorAll('.modal').forEach((el) => {
    if (bs && bs.Modal) {
      const inst = bs.Modal.getInstance(el);
      if (inst) {
        try {
          if (el.classList.contains('show')) {
            inst.hide();
          }
          inst.dispose();
        } catch {
          // Ignore cleanup errors
        }
      }
    }
    el.classList.remove('show');
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => bd.remove());
  document.body.classList.remove('modal-open');
  document.body.style.removeProperty('overflow');
  document.body.style.removeProperty('padding-right');
}

function getRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  if (raw === 'login' || raw === 'register' || raw === 'dashboard' || raw === 'profile') {
    return raw;
  }
  return 'home';
}

function navigate(route) {
  const targetHash = route === 'home' ? '#/' : `#/${route}`;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  } else {
    handleRouteChange();
  }
}

function refreshDashboardData({ keepCardId = null, applyAutoShuffle = true } = {}) {
  const user = getCurrentUser();
  if (!user) return;
  const result = getUserDeck(user.id, state.categoryFilter, state.searchQuery);
  state.categories = result.categories;
  state.stats = result.stats;

  let nextCards = result.cards;
  if (applyAutoShuffle && state.prefs.autoShuffle && nextCards.length > 1) {
    nextCards = shuffleCopy(nextCards);
  }
  state.deckCards = nextCards;

  if (state.deckCards.length === 0) {
    state.currentIndex = 0;
  } else if (keepCardId) {
    const idx = state.deckCards.findIndex((c) => c.id === keepCardId);
    state.currentIndex = idx >= 0 ? idx : Math.min(state.currentIndex, state.deckCards.length - 1);
  } else {
    state.currentIndex = Math.min(state.currentIndex, state.deckCards.length - 1);
  }
}

function renderNavbar(user, activeRoute) {
  const isDark = state.prefs.theme === 'dark';
  return `
    <header class="fm-liquid-nav">
      <div class="container py-2">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <a href="#/" class="fm-brand">
            <span class="fm-brand-mark"><i class="bi bi-layers-half"></i></span>
            <span>FlashMind</span>
          </a>

          <div class="d-flex flex-wrap align-items-center gap-2 ms-auto">
            <label class="fm-ios-switch-wrap me-1" for="theme-toggle-switch" title="Toggle Dark or Light Mode">
              <i class="bi ${isDark ? 'bi-moon-stars-fill text-info' : 'bi-sun-fill text-warning'}" aria-hidden="true"></i>
              <span class="small fw-semibold fm-muted d-none d-sm-inline">${isDark ? 'Dark' : 'Light'}</span>
              <span class="fm-ios-switch fm-ios-switch-sm">
                <input
                  type="checkbox"
                  id="theme-toggle-switch"
                  role="switch"
                  aria-label="Toggle Dark Mode"
                  ${isDark ? 'checked' : ''}
                />
                <span class="fm-ios-slider"></span>
              </span>
            </label>

            ${
              user
                ? `
              <nav class="d-flex flex-wrap align-items-center gap-1" aria-label="Primary navigation">
                <a href="#/dashboard" class="fm-nav-link ${activeRoute === 'dashboard' ? 'active' : ''}">
                  <i class="bi bi-grid-1x2 me-1"></i>Dashboard
                </a>
                <a href="#/profile" class="fm-nav-link ${activeRoute === 'profile' ? 'active' : ''}">
                  <i class="bi bi-person-circle me-1"></i>User Profile
                </a>
                <span class="fm-user-badge text-truncate d-none d-md-inline-flex" title="${escapeHtml(user.fullName)}">
                  <i class="bi bi-mortarboard-fill"></i>
                  <span class="text-truncate">${escapeHtml(user.fullName)}</span>
                </span>
                <button type="button" id="logout-btn" class="btn btn-fm-outline btn-sm ms-1">
                  <i class="bi bi-box-arrow-right me-1"></i>Logout
                </button>
              </nav>
            `
                : `
              <nav class="d-flex flex-wrap align-items-center gap-1" aria-label="Primary navigation">
                <a href="#/" class="fm-nav-link ${activeRoute === 'home' ? 'active' : ''}">Home</a>
                <a href="#/login" class="fm-nav-link ${activeRoute === 'login' ? 'active' : ''}">Login</a>
                <a href="#/register" class="btn btn-fm-primary btn-sm ms-1">Register</a>
              </nav>
            `
            }
          </div>
        </div>
      </div>
    </header>
  `;
}

function renderFlashBanner(flash) {
  if (!flash) return '';
  const iconMap = {
    success: 'bi-check-circle-fill',
    danger: 'bi-exclamation-triangle-fill',
    warning: 'bi-exclamation-circle-fill',
    info: 'bi-info-circle-fill',
  };
  const icon = iconMap[flash.type] || 'bi-info-circle-fill';
  return `
    <div id="flash-banner" class="alert alert-${escapeHtml(flash.type)} alert-dismissible fade show rounded-4 shadow-sm d-flex align-items-center gap-2 mb-4" role="alert">
      <i class="bi ${icon}"></i>
      <div class="flex-grow-1">${escapeHtml(flash.text)}</div>
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>
  `;
}

function renderFooter() {
  return `
    <footer class="fm-footer py-3 mt-5">
      <div class="container d-flex flex-column flex-sm-row align-items-center justify-content-between gap-2">
        <span><strong>FlashMind</strong> — Active Recall &amp; Spaced Flashcards</span>
        <span>Saved locally in your browser &bull; Instant offline-ready study</span>
      </div>
    </footer>
  `;
}

function renderHomeView(user, flash) {
  const sample = HOME_PREVIEW_CARDS[state.homePreviewIndex] || HOME_PREVIEW_CARDS[0];
  return `
    <main class="container py-4 py-lg-5">
      ${renderFlashBanner(flash)}
      <section class="row align-items-center g-4 g-lg-5 py-2">
        <div class="col-lg-6">
          <h1 class="fm-hero-title mb-3">
            Master every exam with active recall and Liquid Glass clarity.
          </h1>
          <p class="fs-5 fm-muted mb-4">
            Build custom flashcard decks, test yourself under a 15-second timer, and track mastery across every subject right in your browser.
          </p>
          <div class="d-flex flex-wrap gap-3">
            ${
              user
                ? `
              <a href="#/dashboard" class="btn btn-fm-primary btn-lg px-4">
                <i class="bi bi-play-fill me-1"></i>Open Dashboard
              </a>
              <a href="#/profile" class="btn btn-fm-outline btn-lg px-4">
                User Profile
              </a>
            `
                : `
              <a href="#/register" class="btn btn-fm-primary btn-lg px-4">
                Get Started Free
              </a>
              <a href="#/login" class="btn btn-fm-outline btn-lg px-4">
                Login
              </a>
            `
            }
          </div>
        </div>

        <div class="col-lg-6">
          <div class="fm-liquid-card p-3 p-sm-4">
            <div class="d-flex align-items-center justify-content-between mb-3">
              <span class="fw-semibold small text-uppercase fm-muted">Interactive Demo Card</span>
              <span id="hero-preview-counter" class="font-mono-nums small fw-semibold fm-muted">
                ${state.homePreviewIndex + 1} / ${HOME_PREVIEW_CARDS.length}
              </span>
            </div>

            <div class="fm-flip-scene mb-3">
              <div
                id="hero-preview-card"
                class="fm-flip-card fm-flip-card-compact ${state.homePreviewFlipped ? 'is-flipped' : ''}"
                role="button"
                tabindex="0"
                aria-label="Flip sample flashcard"
              >
                <div class="fm-flip-face">
                  <div class="d-flex justify-content-between align-items-center">
                    <span class="small fw-semibold text-primary">${escapeHtml(sample.category)}</span>
                    <span class="small fm-muted">Question</span>
                  </div>
                  <div class="fm-card-body-text my-auto py-2">
                    ${escapeHtml(sample.question)}
                  </div>
                  <div class="small fm-muted d-flex align-items-center gap-2">
                    <i class="bi bi-hand-index"></i>
                    <span>Click card to reveal answer</span>
                  </div>
                </div>

                <div class="fm-flip-face fm-flip-face-back">
                  <div class="d-flex justify-content-between align-items-center">
                    <span class="small fw-semibold text-info">${escapeHtml(sample.category)}</span>
                    <span class="small fw-semibold text-info">Answer</span>
                  </div>
                  <div class="fm-card-body-text my-auto py-2">
                    ${escapeHtml(sample.answer)}
                  </div>
                  <div class="small fm-muted d-flex align-items-center gap-2">
                    <i class="bi bi-arrow-repeat"></i>
                    <span>Click card to return to question</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="d-flex align-items-center justify-content-between gap-2">
              <button type="button" id="hero-prev-btn" class="btn btn-fm-outline btn-sm px-3">
                <i class="bi bi-chevron-left me-1"></i>Previous
              </button>
              <button type="button" id="hero-flip-btn" class="btn btn-fm-primary btn-sm px-3">
                ${state.homePreviewFlipped ? 'Show Question' : 'Show Answer'}
              </button>
              <button type="button" id="hero-next-btn" class="btn btn-fm-outline btn-sm px-3">
                Next<i class="bi bi-chevron-right ms-1"></i>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="row g-4 mt-4 pt-2">
        <div class="col-md-4">
          <div class="fm-liquid-card fm-liquid-card-hover p-4 h-100">
            <div class="fm-feature-icon fm-icon-indigo mb-3">
              <i class="bi bi-front"></i>
            </div>
            <h2 class="h5 fw-bold mb-2">Smart Flip Cards</h2>
            <p class="fm-muted mb-0">
              Smooth 3D card flips with Spacebar and Arrow key controls keep study sessions fast and distraction-free.
            </p>
          </div>
        </div>
        <div class="col-md-4">
          <div class="fm-liquid-card fm-liquid-card-hover p-4 h-100">
            <div class="fm-feature-icon fm-icon-sky mb-3">
              <i class="bi bi-collection"></i>
            </div>
            <h2 class="h5 fw-bold mb-2">Custom Decks</h2>
            <p class="fm-muted mb-0">
              Start immediately with 6 curated cards and add, edit, search, or organize your own categories anytime.
            </p>
          </div>
        </div>
        <div class="col-md-4">
          <div class="fm-liquid-card fm-liquid-card-hover p-4 h-100">
            <div class="fm-feature-icon fm-icon-emerald mb-3">
              <i class="bi bi-stopwatch"></i>
            </div>
            <h2 class="h5 fw-bold mb-2">Progress Tracking</h2>
            <p class="fm-muted mb-0">
              Mark mastered concepts, toggle 15-second timed quiz sprints, and inspect category-level mastery stats.
            </p>
          </div>
        </div>
      </section>
    </main>
  `;
}

function renderRegisterView(flash) {
  return `
    <main class="container py-5">
      <div class="row justify-content-center">
        <div class="col-md-8 col-lg-5">
          ${renderFlashBanner(flash)}
          <div class="fm-liquid-card p-4 p-sm-5">
            <div class="mb-4">
              <h1 class="h3 fw-bold mb-1">Create your account</h1>
              <p class="fm-muted mb-0">
                Includes 6 starter flashcards across Programming, Science, and General Knowledge.
              </p>
            </div>

            <div id="register-error" class="alert alert-danger d-none rounded-4" role="alert"></div>

            <form id="register-form" novalidate>
              <div class="mb-3">
                <label for="reg-name" class="form-label fw-semibold">Full Name</label>
                <input
                  type="text"
                  id="reg-name"
                  class="form-control fm-input"
                  placeholder="Alex Rivera"
                  required
                  minlength="2"
                  maxlength="100"
                />
              </div>

              <div class="mb-3">
                <label for="reg-email" class="form-label fw-semibold">Email Address</label>
                <input
                  type="email"
                  id="reg-email"
                  class="form-control fm-input"
                  placeholder="alex@university.edu"
                  required
                  maxlength="150"
                />
              </div>

              <div class="mb-3">
                <label for="reg-bio" class="form-label fw-semibold">
                  Study Goal / Bio <span class="fm-muted fw-normal">(Optional)</span>
                </label>
                <textarea
                  id="reg-bio"
                  class="form-control fm-input"
                  rows="2"
                  maxlength="300"
                  placeholder="e.g., Preparing for midterm algorithms and biology exams"
                ></textarea>
              </div>

              <div class="mb-4">
                <label for="reg-password" class="form-label fw-semibold">Password</label>
                <div class="input-group">
                  <input
                    type="password"
                    id="reg-password"
                    class="form-control fm-input"
                    placeholder="Minimum 6 characters"
                    required
                    minlength="6"
                    maxlength="128"
                  />
                  <button
                    type="button"
                    class="btn btn-fm-outline toggle-password-btn"
                    data-target="reg-password"
                    aria-label="Toggle password visibility"
                  >
                    <i class="bi bi-eye"></i>
                  </button>
                </div>
              </div>

              <button type="submit" class="btn btn-fm-primary w-100 py-2">
                Create Account &amp; Start Studying
              </button>
            </form>

            <hr class="fm-divider my-4" />
            <p class="text-center mb-0 fm-muted small">
              Already have an account? <a href="#/login" class="fw-semibold text-decoration-none">Log in here</a>
            </p>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderLoginView(flash) {
  return `
    <main class="container py-5">
      <div class="row justify-content-center">
        <div class="col-md-8 col-lg-5">
          ${renderFlashBanner(flash)}
          <div class="fm-liquid-card p-4 p-sm-5">
            <div class="mb-4">
              <h1 class="h3 fw-bold mb-1">Welcome back</h1>
              <p class="fm-muted mb-0">Sign in to open your flashcard decks and mastery stats.</p>
            </div>

            <div id="login-error" class="alert alert-danger d-none rounded-4" role="alert"></div>

            <form id="login-form" novalidate>
              <div class="mb-3">
                <label for="login-email" class="form-label fw-semibold">Email Address</label>
                <input
                  type="email"
                  id="login-email"
                  class="form-control fm-input"
                  placeholder="you@example.com"
                  required
                />
              </div>

              <div class="mb-4">
                <label for="login-password" class="form-label fw-semibold">Password</label>
                <div class="input-group">
                  <input
                    type="password"
                    id="login-password"
                    class="form-control fm-input"
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    class="btn btn-fm-outline toggle-password-btn"
                    data-target="login-password"
                    aria-label="Toggle password visibility"
                  >
                    <i class="bi bi-eye"></i>
                  </button>
                </div>
              </div>

              <button type="submit" class="btn btn-fm-primary w-100 py-2 mb-3">
                Log In
              </button>
            </form>

            <button type="button" id="demo-quick-login-btn" class="btn btn-fm-sky w-100 py-2">
              <i class="bi bi-lightning-charge-fill me-1"></i>Demo Quick Login
            </button>
            <div class="text-center small fm-muted mt-2">
              Instant 1-click access with 6 pre-loaded flashcards
            </div>

            <hr class="fm-divider my-4" />
            <p class="text-center mb-0 fm-muted small">
              New to FlashMind? <a href="#/register" class="fw-semibold text-decoration-none">Create an account</a>
            </p>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderDashboardDeckRegion() {
  const cards = state.deckCards;
  const hasCards = cards.length > 0;
  const activeIdx = state.quizActive ? state.quizIndex : state.currentIndex;
  const card = hasCards ? cards[Math.min(activeIdx, cards.length - 1)] : null;
  const counterText = hasCards
    ? `Card ${Math.min(activeIdx, cards.length - 1) + 1} of ${cards.length}`
    : '0 cards';

  if (state.quizSummary) {
    const { score, total, timeouts, accuracy } = state.quizSummary;
    return `
      <div id="quiz-summary-panel" class="fm-liquid-card p-4 p-sm-5 text-center">
        <div class="fm-feature-icon fm-icon-emerald mx-auto mb-3">
          <i class="bi bi-trophy-fill"></i>
        </div>
        <h2 class="h3 fw-bold mb-2">Timed Quiz Complete</h2>
        <p class="fm-muted mb-4">Here is how you performed across this deck:</p>

        <div class="row g-3 justify-content-center mb-4">
          <div class="col-4 col-sm-3">
            <div class="fm-liquid-card p-3">
              <div class="small fm-muted mb-1">Score</div>
              <div id="quiz-final-score" class="h4 fw-bold font-mono-nums mb-0">${score} / ${total}</div>
            </div>
          </div>
          <div class="col-4 col-sm-3">
            <div class="fm-liquid-card p-3">
              <div class="small fm-muted mb-1">Accuracy</div>
              <div id="quiz-final-accuracy" class="h4 fw-bold font-mono-nums text-primary mb-0">${accuracy}%</div>
            </div>
          </div>
          <div class="col-4 col-sm-3">
            <div class="fm-liquid-card p-3">
              <div class="small fm-muted mb-1">Timeouts</div>
              <div id="quiz-final-timeouts" class="h4 fw-bold font-mono-nums mb-0">${timeouts}</div>
            </div>
          </div>
        </div>

        <div class="d-flex flex-wrap justify-content-center gap-2">
          <button type="button" id="quiz-restart-btn" class="btn btn-fm-primary px-4">
            <i class="bi bi-arrow-clockwise me-1"></i>Play Again
          </button>
          <button type="button" id="quiz-exit-btn" class="btn btn-fm-outline px-4">
            Return to Study Mode
          </button>
        </div>
      </div>
    `;
  }

  if (!hasCards || !card) {
    const isFiltered = state.categoryFilter !== 'All' || state.searchQuery.trim() !== '';
    return `
      <div class="fm-liquid-card p-5 text-center">
        <div class="fm-feature-icon fm-icon-indigo mx-auto mb-3">
          <i class="bi bi-journal-x"></i>
        </div>
        <h2 class="h4 fw-bold mb-2">
          ${isFiltered ? 'No matching flashcards found' : 'Your deck is empty'}
        </h2>
        <p class="fm-muted mb-4">
          ${
            isFiltered
              ? 'Try clearing your search keyword or switching the category filter.'
              : 'Add your first flashcard to begin practicing active recall.'
          }
        </p>
        <div class="d-flex flex-wrap justify-content-center gap-2">
          ${
            isFiltered
              ? `<button type="button" id="empty-reset-filters-btn" class="btn btn-fm-outline">Reset Filters</button>`
              : ''
          }
          <button type="button" id="empty-add-card-btn" class="btn btn-fm-primary">
            <i class="bi bi-plus-lg me-1"></i>Add Flashcard
          </button>
        </div>
      </div>
    `;
  }

  const timerPercent = Math.max(0, Math.round((state.quizSecondsLeft / QUIZ_SECONDS) * 100));
  const isUrgent = state.quizSecondsLeft <= 5;

  return `
    ${
      state.quizActive
        ? `
      <div id="quiz-status-bar" class="fm-liquid-card p-3 p-sm-4 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex align-items-center gap-3">
            <span class="fw-bold text-primary">
              <i class="bi bi-stopwatch-fill me-1"></i>Timed Quiz
            </span>
            <span class="font-mono-nums small fw-semibold fm-muted">
              Card ${state.quizIndex + 1} of ${cards.length} &bull; Score: ${state.quizScore}
            </span>
          </div>
          <div id="quiz-timer-display" class="font-mono-nums fw-bold fs-5 ${isUrgent ? 'text-danger' : ''}">
            ${state.quizSecondsLeft}s
          </div>
        </div>
        <div class="fm-progress mb-3">
          <div
            id="quiz-timer-bar"
            class="progress-bar fm-quiz-timer-bar ${isUrgent ? 'is-urgent' : ''}"
            role="progressbar"
            style="width: ${timerPercent}%"
            aria-valuenow="${state.quizSecondsLeft}"
            aria-valuemin="0"
            aria-valuemax="${QUIZ_SECONDS}"
          ></div>
        </div>
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <button type="button" id="quiz-flip-btn" class="btn btn-fm-outline btn-sm">
            ${state.isFlipped ? 'Show Question' : 'Show Answer'}
          </button>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" id="quiz-miss-btn" class="btn btn-fm-outline btn-sm" ${state.quizLocked ? 'disabled' : ''}>
              <i class="bi bi-x-circle me-1"></i>Needs Review
            </button>
            <button type="button" id="quiz-correct-btn" class="btn btn-fm-primary btn-sm" ${state.quizLocked ? 'disabled' : ''}>
              <i class="bi bi-check-circle me-1"></i>Got It (+1)
            </button>
          </div>
        </div>
      </div>
    `
        : ''
    }

    <div class="fm-flip-scene mb-3">
      <div
        id="study-flip-card"
        class="fm-flip-card ${state.isFlipped ? 'is-flipped' : ''}"
        role="button"
        tabindex="0"
        aria-label="Flip flashcard"
      >
        <div class="fm-flip-face">
          <div class="d-flex align-items-center justify-content-between gap-2">
            <span class="small fw-semibold text-primary">${escapeHtml(card.category)}</span>
            <span class="small fw-semibold ${card.isMastered ? 'text-success' : 'fm-muted'}">
              ${card.isMastered ? '<i class="bi bi-check-circle-fill me-1"></i>Mastered' : 'Question'}
            </span>
          </div>

          <div class="fm-card-body-text my-auto py-3">
            ${escapeHtml(card.question)}
          </div>

          <div class="d-flex align-items-center justify-content-between small fm-muted">
            <span><i class="bi bi-hand-index me-1"></i>Click card or press <span class="fm-kbd">Space</span></span>
            <span class="font-mono-nums">${counterText}</span>
          </div>
        </div>

        <div class="fm-flip-face fm-flip-face-back">
          <div class="d-flex align-items-center justify-content-between gap-2">
            <span class="small fw-semibold text-info">${escapeHtml(card.category)}</span>
            <span class="small fw-semibold text-info">Answer</span>
          </div>

          <div class="fm-card-body-text my-auto py-3">
            ${escapeHtml(card.answer)}
          </div>

          <div class="d-flex align-items-center justify-content-between small fm-muted">
            <span><i class="bi bi-arrow-repeat me-1"></i>Click card or press <span class="fm-kbd">Space</span></span>
            <span class="font-mono-nums">${counterText}</span>
          </div>
        </div>
      </div>
    </div>

    ${
      state.quizActive
        ? ''
        : `
      <div class="fm-liquid-card p-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" id="prev-card-btn" class="btn btn-fm-outline" ${cards.length <= 1 ? 'disabled' : ''}>
              <i class="bi bi-arrow-left me-1"></i>Previous
            </button>
            <button type="button" id="toggle-flip-btn" class="btn btn-fm-primary">
              ${state.isFlipped ? 'Show Question' : 'Show Answer'}
            </button>
            <button type="button" id="next-card-btn" class="btn btn-fm-outline" ${cards.length <= 1 ? 'disabled' : ''}>
              Next<i class="bi bi-arrow-right ms-1"></i>
            </button>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              id="toggle-mastered-btn"
              class="btn btn-fm-mastered ${card.isMastered ? 'is-mastered' : ''}"
            >
              <i class="bi ${card.isMastered ? 'bi-check-circle-fill' : 'bi-circle'} me-1"></i>
              ${card.isMastered ? 'Mastered' : 'Mark Mastered'}
            </button>
            <button type="button" id="edit-card-btn" class="btn btn-fm-outline" title="Edit Card">
              <i class="bi bi-pencil-square me-1"></i>Edit
            </button>
            <button type="button" id="delete-card-btn" class="btn btn-outline-danger rounded-4 fw-semibold" title="Delete Card">
              <i class="bi bi-trash3 me-1"></i>Delete
            </button>
          </div>
        </div>

        <div class="mt-3 pt-2 border-top fm-divider d-flex flex-wrap align-items-center justify-content-between gap-2 small fm-muted">
          <span>
            Shortcuts: <span class="fm-kbd">Space</span> Flip &bull;
            <span class="fm-kbd">&larr;</span>/<span class="fm-kbd">&rarr;</span> Navigate &bull;
            <span class="fm-kbd">M</span> Mastered
          </span>
          <span class="font-mono-nums fw-semibold" id="card-counter">${counterText}</span>
        </div>
      </div>
    `
    }
  `;
}

function renderDashboardView(user, flash) {
  const categoryOptions = ['All', ...state.categories]
    .map(
      (cat) =>
        `<option value="${escapeHtml(cat)}" ${state.categoryFilter === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`
    )
    .join('');

  const modalCategories = [...state.categories]
    .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
    .join('');

  const activeIdx = state.quizActive ? state.quizIndex : state.currentIndex;
  const counterBadge =
    state.deckCards.length > 0
      ? `Card ${Math.min(activeIdx, state.deckCards.length - 1) + 1} of ${state.deckCards.length}`
      : '0 cards';

  return `
    <main class="container py-4">
      ${renderFlashBanner(flash)}

      <!-- Live Progress Header -->
      <section class="fm-liquid-card p-3 p-sm-4 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-2">
          <div>
            <h1 class="h4 fw-bold mb-1">Study Dashboard</h1>
            <p class="small fm-muted mb-0">
              Welcome, ${escapeHtml(user.fullName)} &bull;
              <span id="mastered-cards-count" class="font-mono-nums fw-semibold">${state.stats.mastered}</span> of
              <span id="total-cards-count" class="font-mono-nums fw-semibold">${state.stats.total}</span> cards mastered
            </p>
          </div>
          <div class="d-flex align-items-center gap-3">
            <div class="text-end">
              <div class="small fm-muted">Mastery</div>
              <div id="mastery-percent-label" class="h4 fw-bold font-mono-nums text-primary mb-0">
                ${state.stats.masteryPercent}%
              </div>
            </div>
            <button type="button" id="add-card-btn" class="btn btn-fm-primary">
              <i class="bi bi-plus-lg me-1"></i>Add Card
            </button>
          </div>
        </div>

        <div class="fm-progress">
          <div
            id="mastery-progress-bar"
            class="progress-bar fm-progress-bar"
            role="progressbar"
            style="width: ${state.stats.masteryPercent}%"
            aria-valuenow="${state.stats.masteryPercent}"
            aria-valuemin="0"
            aria-valuemax="100"
          ></div>
        </div>
      </section>

      <!-- Controls & iOS Sliding Switches -->
      <section class="fm-liquid-card p-3 mb-4">
        <div class="row g-2 align-items-center">
          <div class="col-sm-6 col-md-3">
            <label for="category-filter" class="visually-hidden">Filter by Category</label>
            <select id="category-filter" class="form-select fm-select">
              ${categoryOptions}
            </select>
          </div>

          <div class="col-sm-6 col-md-4">
            <div class="fm-search-group">
              <i class="bi bi-search fm-search-icon" aria-hidden="true"></i>
              <input
                type="text"
                id="card-search-input"
                class="form-control fm-input fm-search-input"
                placeholder="Search question, answer, topic..."
                value="${escapeHtml(state.searchQuery)}"
                aria-label="Search flashcards"
              />
              <button
                type="button"
                id="clear-search-btn"
                class="fm-search-clear ${state.searchQuery ? '' : 'd-none'}"
                aria-label="Clear search"
              >
                <i class="bi bi-x-circle-fill"></i>
              </button>
            </div>
          </div>

          <div class="col-md-5 d-flex flex-wrap align-items-center justify-content-md-end gap-2">
            <button type="button" id="shuffle-deck-btn" class="btn btn-fm-outline btn-sm" title="Shuffle current deck">
              <i class="bi bi-shuffle me-1"></i>Shuffle
            </button>
            <span id="deck-counter-top" class="font-mono-nums small fw-semibold fm-muted px-2">
              ${counterBadge}
            </span>
          </div>
        </div>

        <hr class="fm-divider my-3" />

        <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <label class="fm-ios-switch-wrap" for="auto-shuffle-switch">
            <span class="fm-ios-switch">
              <input
                type="checkbox"
                id="auto-shuffle-switch"
                role="switch"
                ${state.prefs.autoShuffle ? 'checked' : ''}
              />
              <span class="fm-ios-slider"></span>
            </span>
            <span class="small fw-semibold">Auto-Shuffle</span>
          </label>

          <label class="fm-ios-switch-wrap" for="timed-quiz-switch">
            <span class="fm-ios-switch">
              <input
                type="checkbox"
                id="timed-quiz-switch"
                role="switch"
                ${state.quizActive ? 'checked' : ''}
                ${state.deckCards.length === 0 ? 'disabled' : ''}
              />
              <span class="fm-ios-slider"></span>
            </span>
            <span class="small fw-semibold">15s Timed Quiz Mode</span>
          </label>

          <label class="fm-ios-switch-wrap" for="sound-effects-switch">
            <span class="fm-ios-switch">
              <input
                type="checkbox"
                id="sound-effects-switch"
                role="switch"
                ${state.prefs.soundEnabled ? 'checked' : ''}
              />
              <span class="fm-ios-slider"></span>
            </span>
            <span class="small fw-semibold">Sound Effects</span>
          </label>
        </div>
      </section>

      <!-- Active Deck / Quiz Region -->
      <section id="dashboard-deck-region">
        ${renderDashboardDeckRegion()}
      </section>

      <!-- Add / Edit Flashcard Modal -->
      <div class="modal" id="cardModal" tabindex="-1" aria-labelledby="cardModalTitle" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content fm-modal-glass p-2">
            <div class="modal-header border-0 pb-0">
              <h2 class="modal-title h5 fw-bold" id="cardModalTitle">Add Flashcard</h2>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <form id="card-form" novalidate>
              <div class="modal-body">
                <div id="card-modal-error" class="alert alert-danger d-none rounded-4 small py-2" role="alert"></div>
                <div class="mb-3">
                  <label for="card-category-select" class="form-label fw-semibold">Category</label>
                  <select id="card-category-select" class="form-select fm-select mb-2">
                    ${modalCategories}
                    <option value="__custom__">+ Custom Category...</option>
                  </select>
                  <input
                    type="text"
                    id="card-custom-category-input"
                    class="form-control fm-input d-none"
                    placeholder="Enter custom category name"
                    maxlength="60"
                  />
                </div>
                <div class="mb-3">
                  <label for="card-question-input" class="form-label fw-semibold">Question</label>
                  <textarea
                    id="card-question-input"
                    class="form-control fm-input"
                    rows="3"
                    placeholder="Enter the prompt or concept..."
                    required
                    maxlength="500"
                  ></textarea>
                </div>
                <div class="mb-2">
                  <label for="card-answer-input" class="form-label fw-semibold">Answer</label>
                  <textarea
                    id="card-answer-input"
                    class="form-control fm-input"
                    rows="3"
                    placeholder="Enter the clear answer..."
                    required
                    maxlength="1000"
                  ></textarea>
                </div>
              </div>
              <div class="modal-footer border-0 pt-0">
                <button type="button" class="btn btn-fm-outline" data-bs-dismiss="modal">Cancel</button>
                <button type="submit" id="save-card-btn" class="btn btn-fm-primary">Save Flashcard</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Delete Confirmation Modal -->
      <div class="modal" id="deleteModal" tabindex="-1" aria-labelledby="deleteModalTitle" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered modal-sm">
          <div class="modal-content fm-modal-glass p-2">
            <div class="modal-header border-0 pb-0">
              <h2 class="modal-title h5 fw-bold" id="deleteModalTitle">Delete Flashcard?</h2>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body small fm-muted">
              This card will be permanently removed from your local deck.
            </div>
            <div class="modal-footer border-0 pt-0">
              <button type="button" class="btn btn-fm-outline btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" id="confirm-delete-btn" class="btn btn-danger btn-sm rounded-3 fw-semibold">
                Delete Card
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderProfileView(user, flash) {
  const { stats, breakdown } = getProfileStats(user.id);
  const breakdownHtml =
    breakdown.length > 0
      ? breakdown
          .map(
            (row) => `
          <div class="mb-3">
            <div class="d-flex justify-content-between small fw-semibold mb-1">
              <span>${escapeHtml(row.category)}</span>
              <span class="font-mono-nums fm-muted">${row.mastered}/${row.total} (${row.percent}%)</span>
            </div>
            <div class="fm-progress">
              <div class="progress-bar fm-progress-bar" style="width: ${row.percent}%"></div>
            </div>
          </div>
        `
          )
          .join('')
      : '<p class="small fm-muted mb-0">No flashcards created yet.</p>';

  return `
    <main class="container py-4 py-lg-5">
      ${renderFlashBanner(flash)}

      <div class="row g-4">
        <div class="col-lg-5">
          <div class="fm-liquid-card p-4 mb-4">
            <div class="d-flex align-items-center gap-3 mb-3">
              <div class="fm-brand-mark" style="width: 48px; height: 48px; font-size: 1.3rem;">
                <i class="bi bi-person-fill"></i>
              </div>
              <div>
                <h1 class="h4 fw-bold mb-0">${escapeHtml(user.fullName)}</h1>
                <div class="small fm-muted">${escapeHtml(user.email)}</div>
              </div>
            </div>

            <div class="small fm-muted mb-2">
              <i class="bi bi-calendar3 me-1"></i>Member since ${escapeHtml(formatDate(user.createdAt))}
            </div>
            <div class="small">
              <span class="fw-semibold">Study Goal:</span>
              <span class="fm-muted">${user.bio ? escapeHtml(user.bio) : 'No study goal set yet.'}</span>
            </div>
          </div>

          <div class="row g-3 mb-4">
            <div class="col-4">
              <div class="fm-liquid-card p-3 text-center h-100">
                <div class="small fm-muted mb-1">Total</div>
                <div class="h4 fw-bold font-mono-nums mb-0">${stats.total}</div>
              </div>
            </div>
            <div class="col-4">
              <div class="fm-liquid-card p-3 text-center h-100">
                <div class="small fm-muted mb-1">Mastered</div>
                <div class="h4 fw-bold font-mono-nums text-success mb-0">${stats.mastered}</div>
              </div>
            </div>
            <div class="col-4">
              <div class="fm-liquid-card p-3 text-center h-100">
                <div class="small fm-muted mb-1">Mastery</div>
                <div class="h4 fw-bold font-mono-nums text-primary mb-0">${stats.masteryPercent}%</div>
              </div>
            </div>
          </div>

          <div class="fm-liquid-card p-4">
            <h2 class="h6 fw-bold mb-3">Category Breakdown</h2>
            ${breakdownHtml}
          </div>
        </div>

        <div class="col-lg-7">
          <div class="fm-liquid-card p-4 mb-4">
            <h2 class="h5 fw-bold mb-3">Edit Profile Details</h2>
            <div id="profile-error" class="alert alert-danger d-none rounded-4 small py-2" role="alert"></div>
            <form id="profile-form" novalidate>
              <div class="mb-3">
                <label for="profile-name" class="form-label fw-semibold">Full Name</label>
                <input
                  type="text"
                  id="profile-name"
                  class="form-control fm-input"
                  value="${escapeHtml(user.fullName)}"
                  required
                  minlength="2"
                  maxlength="100"
                />
              </div>
              <div class="mb-3">
                <label for="profile-bio" class="form-label fw-semibold">Study Goal / Bio</label>
                <textarea
                  id="profile-bio"
                  class="form-control fm-input"
                  rows="3"
                  maxlength="300"
                  placeholder="Describe your exam or study goal..."
                >${escapeHtml(user.bio || '')}</textarea>
              </div>
              <button type="submit" class="btn btn-fm-primary">Save Profile Changes</button>
            </form>
          </div>

          <div class="fm-liquid-card p-4">
            <h2 class="h5 fw-bold mb-3">Change Password</h2>
            <div id="password-error" class="alert alert-danger d-none rounded-4 small py-2" role="alert"></div>
            <form id="password-form" novalidate>
              <div class="mb-3">
                <label for="current-password" class="form-label fw-semibold">Current Password</label>
                <input type="password" id="current-password" class="form-control fm-input" required />
              </div>
              <div class="row g-3 mb-3">
                <div class="col-sm-6">
                  <label for="new-password" class="form-label fw-semibold">New Password</label>
                  <input type="password" id="new-password" class="form-control fm-input" minlength="6" required />
                </div>
                <div class="col-sm-6">
                  <label for="confirm-password" class="form-label fw-semibold">Confirm Password</label>
                  <input type="password" id="confirm-password" class="form-control fm-input" minlength="6" required />
                </div>
              </div>
              <button type="submit" class="btn btn-fm-outline">Update Password</button>
            </form>
          </div>
        </div>
      </div>
    </main>
  `;
}

function updateDashboardProgressDOM() {
  const masteredEl = document.getElementById('mastered-cards-count');
  const totalEl = document.getElementById('total-cards-count');
  const pctEl = document.getElementById('mastery-percent-label');
  const barEl = document.getElementById('mastery-progress-bar');
  const topCounterEl = document.getElementById('deck-counter-top');
  const quizSwitchEl = document.getElementById('timed-quiz-switch');

  if (masteredEl) masteredEl.textContent = String(state.stats.mastered);
  if (totalEl) totalEl.textContent = String(state.stats.total);
  if (pctEl) pctEl.textContent = `${state.stats.masteryPercent}%`;
  if (barEl) {
    barEl.style.width = `${state.stats.masteryPercent}%`;
    barEl.setAttribute('aria-valuenow', String(state.stats.masteryPercent));
  }
  if (topCounterEl) {
    const activeIdx = state.quizActive ? state.quizIndex : state.currentIndex;
    topCounterEl.textContent =
      state.deckCards.length > 0
        ? `Card ${Math.min(activeIdx, state.deckCards.length - 1) + 1} of ${state.deckCards.length}`
        : '0 cards';
  }
  if (quizSwitchEl) {
    quizSwitchEl.checked = state.quizActive;
    quizSwitchEl.disabled = state.deckCards.length === 0;
  }
}

function refreshDeckRegionDOM() {
  const region = document.getElementById('dashboard-deck-region');
  if (!region) {
    render();
    return;
  }
  region.innerHTML = renderDashboardDeckRegion();
  updateDashboardProgressDOM();
  bindDeckRegionEvents();
}

function startTimedQuiz() {
  if (state.deckCards.length === 0) return;
  clearQuizTimers();
  state.quizActive = true;
  state.quizSummary = null;
  state.quizIndex = 0;
  state.quizScore = 0;
  state.quizTimeouts = 0;
  state.quizSecondsLeft = QUIZ_SECONDS;
  state.quizLocked = false;
  state.isFlipped = false;

  if (state.prefs.autoShuffle && state.deckCards.length > 1) {
    state.deckCards = shuffleCopy(state.deckCards);
  }

  refreshDeckRegionDOM();
  startQuizCardTimer();
}

function stopTimedQuiz({ showSummary = false } = {}) {
  clearQuizTimers();
  if (showSummary) {
    const total = state.deckCards.length;
    const accuracy = total > 0 ? Math.round((state.quizScore / total) * 100) : 0;
    state.quizSummary = {
      score: state.quizScore,
      total,
      timeouts: state.quizTimeouts,
      accuracy,
    };
    state.quizActive = false;
    playQuizCompleteSound(state.prefs.soundEnabled);
  } else {
    state.quizActive = false;
    state.quizSummary = null;
    state.quizLocked = false;
  }
  refreshDeckRegionDOM();
}

function advanceQuizCard() {
  clearQuizTimers();
  if (!state.quizActive) return;
  if (state.quizIndex + 1 >= state.deckCards.length) {
    stopTimedQuiz({ showSummary: true });
    return;
  }
  state.quizIndex += 1;
  state.isFlipped = false;
  state.quizSecondsLeft = QUIZ_SECONDS;
  state.quizLocked = false;
  refreshDeckRegionDOM();
  startQuizCardTimer();
}

function startQuizCardTimer() {
  clearQuizTimers();
  if (!state.quizActive) return;

  state.quizTimerId = window.setInterval(() => {
    if (!state.quizActive || state.quizLocked) return;
    state.quizSecondsLeft = Math.max(0, state.quizSecondsLeft - 1);

    const displayEl = document.getElementById('quiz-timer-display');
    const barEl = document.getElementById('quiz-timer-bar');
    if (displayEl) {
      displayEl.textContent = `${state.quizSecondsLeft}s`;
      displayEl.classList.toggle('text-danger', state.quizSecondsLeft <= 5);
    }
    if (barEl) {
      const pct = Math.max(0, Math.round((state.quizSecondsLeft / QUIZ_SECONDS) * 100));
      barEl.style.width = `${pct}%`;
      barEl.classList.toggle('is-urgent', state.quizSecondsLeft <= 5);
      barEl.setAttribute('aria-valuenow', String(state.quizSecondsLeft));
    }

    if (state.quizSecondsLeft > 0 && state.quizSecondsLeft <= 3) {
      playTickSound(state.prefs.soundEnabled);
    }

    if (state.quizSecondsLeft === 0) {
      clearQuizTimers();
      state.quizLocked = true;
      state.quizTimeouts += 1;
      state.isFlipped = true;
      playFlipSound(state.prefs.soundEnabled);

      const cardEl = document.getElementById('study-flip-card');
      if (cardEl) cardEl.classList.add('is-flipped');

      const missBtn = document.getElementById('quiz-miss-btn');
      const correctBtn = document.getElementById('quiz-correct-btn');
      if (missBtn) missBtn.setAttribute('disabled', 'true');
      if (correctBtn) correctBtn.setAttribute('disabled', 'true');

      state.quizAdvanceTimeoutId = window.setTimeout(() => {
        advanceQuizCard();
      }, 1200);
    }
  }, 1000);
}

function flipCurrentStudyCard() {
  if (state.deckCards.length === 0 || state.quizSummary) return;
  state.isFlipped = !state.isFlipped;
  playFlipSound(state.prefs.soundEnabled);

  const cardEl = document.getElementById('study-flip-card');
  if (cardEl) {
    cardEl.classList.toggle('is-flipped', state.isFlipped);
  }
  const flipBtn = document.getElementById('toggle-flip-btn') || document.getElementById('quiz-flip-btn');
  if (flipBtn) {
    flipBtn.textContent = state.isFlipped ? 'Show Question' : 'Show Answer';
  }
}

function stepCard(delta) {
  if (state.quizActive || state.quizSummary || state.deckCards.length <= 1) return;
  state.currentIndex = (state.currentIndex + delta + state.deckCards.length) % state.deckCards.length;
  state.isFlipped = false;
  playStepSound(state.prefs.soundEnabled);
  refreshDeckRegionDOM();
}

function toggleCurrentMastered() {
  const user = getCurrentUser();
  if (!user || state.quizActive || state.quizSummary || state.deckCards.length === 0) return;
  const activeCard = state.deckCards[state.currentIndex];
  if (!activeCard) return;

  const updated = toggleFlashcardMastered(user.id, activeCard.id);
  if (!updated) return;

  playMasteredSound(state.prefs.soundEnabled, updated.isMastered);
  // Preserve current deck order while updating card and stats
  state.deckCards[state.currentIndex] = updated;
  const freshDeck = getUserDeck(user.id, state.categoryFilter, state.searchQuery);
  state.stats = freshDeck.stats;
  refreshDeckRegionDOM();
}

function openCardModal(card = null) {
  const modalEl = document.getElementById('cardModal');
  if (!modalEl || !window.bootstrap) return;

  state.editingCardId = card ? card.id : null;
  const titleEl = document.getElementById('cardModalTitle');
  const errEl = document.getElementById('card-modal-error');
  const catSelect = document.getElementById('card-category-select');
  const customCatInput = document.getElementById('card-custom-category-input');
  const qInput = document.getElementById('card-question-input');
  const aInput = document.getElementById('card-answer-input');

  if (errEl) {
    errEl.classList.add('d-none');
    errEl.textContent = '';
  }

  if (titleEl) {
    titleEl.textContent = card ? 'Edit Flashcard' : 'Add Flashcard';
  }

  if (catSelect && customCatInput) {
    const defaultCat = card
      ? card.category
      : state.categoryFilter !== 'All'
        ? state.categoryFilter
        : state.categories[0] || 'Programming';
    const hasOption = Array.from(catSelect.options).some((opt) => opt.value === defaultCat);
    if (hasOption) {
      catSelect.value = defaultCat;
      customCatInput.classList.add('d-none');
      customCatInput.value = '';
    } else {
      catSelect.value = '__custom__';
      customCatInput.classList.remove('d-none');
      customCatInput.value = defaultCat;
    }
  }

  if (qInput) qInput.value = card ? card.question : '';
  if (aInput) aInput.value = card ? card.answer : '';

  const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  modal.show();
}

function openDeleteModal(card) {
  const modalEl = document.getElementById('deleteModal');
  if (!modalEl || !window.bootstrap || !card) return;
  state.deletingCardId = card.id;
  const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  modal.show();
}

function bindDeckRegionEvents() {
  const cardEl = document.getElementById('study-flip-card');
  if (cardEl) {
    cardEl.addEventListener('click', flipCurrentStudyCard);
    cardEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flipCurrentStudyCard();
      }
    });
  }

  document.getElementById('toggle-flip-btn')?.addEventListener('click', flipCurrentStudyCard);
  document.getElementById('quiz-flip-btn')?.addEventListener('click', flipCurrentStudyCard);
  document.getElementById('prev-card-btn')?.addEventListener('click', () => stepCard(-1));
  document.getElementById('next-card-btn')?.addEventListener('click', () => stepCard(1));
  document.getElementById('toggle-mastered-btn')?.addEventListener('click', toggleCurrentMastered);

  document.getElementById('edit-card-btn')?.addEventListener('click', () => {
    const active = state.deckCards[state.currentIndex];
    if (active) openCardModal(active);
  });

  document.getElementById('delete-card-btn')?.addEventListener('click', () => {
    const active = state.deckCards[state.currentIndex];
    if (active) openDeleteModal(active);
  });

  document.getElementById('empty-add-card-btn')?.addEventListener('click', () => openCardModal(null));
  document.getElementById('empty-reset-filters-btn')?.addEventListener('click', () => {
    state.categoryFilter = 'All';
    state.searchQuery = '';
    state.currentIndex = 0;
    state.isFlipped = false;
    refreshDashboardData();
    render();
  });

  document.getElementById('quiz-correct-btn')?.addEventListener('click', () => {
    if (!state.quizActive || state.quizLocked) return;
    state.quizLocked = true;
    state.quizScore += 1;
    playQuizCorrectSound(state.prefs.soundEnabled);
    advanceQuizCard();
  });

  document.getElementById('quiz-miss-btn')?.addEventListener('click', () => {
    if (!state.quizActive || state.quizLocked) return;
    state.quizLocked = true;
    playStepSound(state.prefs.soundEnabled);
    advanceQuizCard();
  });

  document.getElementById('quiz-restart-btn')?.addEventListener('click', () => {
    startTimedQuiz();
  });

  document.getElementById('quiz-exit-btn')?.addEventListener('click', () => {
    stopTimedQuiz({ showSummary: false });
  });
}

function bindGlobalNavEvents() {
  const themeSwitch = document.getElementById('theme-toggle-switch');
  if (themeSwitch) {
    themeSwitch.addEventListener('change', (e) => {
      const nextTheme = e.target.checked ? 'dark' : 'light';
      state.prefs = savePreferences({ theme: nextTheme });
      applyTheme(nextTheme);
      // Update label & icon without losing scroll/focus
      const wrap = themeSwitch.closest('.fm-ios-switch-wrap');
      if (wrap) {
        const icon = wrap.querySelector('i');
        const label = wrap.querySelector('.small');
        if (icon) {
          icon.className = `bi ${nextTheme === 'dark' ? 'bi-moon-stars-fill text-info' : 'bi-sun-fill text-warning'}`;
        }
        if (label) {
          label.textContent = nextTheme === 'dark' ? 'Dark' : 'Light';
        }
      }
    });
  }

  document.getElementById('logout-btn')?.addEventListener('click', () => {
    clearQuizTimers();
    state.quizActive = false;
    state.quizSummary = null;
    logoutUser();
    setFlash('info', 'You have been logged out safely.');
    navigate('login');
  });
}

function bindPasswordToggles() {
  document.querySelectorAll('.toggle-password-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      const isPassword = input.getAttribute('type') === 'password';
      input.setAttribute('type', isPassword ? 'text' : 'password');
      const icon = btn.querySelector('i');
      if (icon) {
        icon.className = isPassword ? 'bi bi-eye-slash' : 'bi bi-eye';
      }
    });
  });
}

function bindViewEvents(user) {
  bindGlobalNavEvents();

  if (state.route === 'home') {
    const flipHero = () => {
      state.homePreviewFlipped = !state.homePreviewFlipped;
      playFlipSound(state.prefs.soundEnabled);
      document.getElementById('hero-preview-card')?.classList.toggle('is-flipped', state.homePreviewFlipped);
      const btn = document.getElementById('hero-flip-btn');
      if (btn) btn.textContent = state.homePreviewFlipped ? 'Show Question' : 'Show Answer';
    };

    const cardEl = document.getElementById('hero-preview-card');
    cardEl?.addEventListener('click', flipHero);
    cardEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flipHero();
      }
    });
    document.getElementById('hero-flip-btn')?.addEventListener('click', flipHero);
    document.getElementById('hero-prev-btn')?.addEventListener('click', () => {
      state.homePreviewIndex =
        (state.homePreviewIndex - 1 + HOME_PREVIEW_CARDS.length) % HOME_PREVIEW_CARDS.length;
      state.homePreviewFlipped = false;
      playStepSound(state.prefs.soundEnabled);
      render();
    });
    document.getElementById('hero-next-btn')?.addEventListener('click', () => {
      state.homePreviewIndex = (state.homePreviewIndex + 1) % HOME_PREVIEW_CARDS.length;
      state.homePreviewFlipped = false;
      playStepSound(state.prefs.soundEnabled);
      render();
    });
  }

  if (state.route === 'register') {
    bindPasswordToggles();
    document.getElementById('register-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('register-error');
      const res = registerUser({
        fullName: document.getElementById('reg-name')?.value,
        email: document.getElementById('reg-email')?.value,
        bio: document.getElementById('reg-bio')?.value,
        password: document.getElementById('reg-password')?.value,
      });
      if (!res.ok) {
        if (errBox) {
          errBox.textContent = res.error;
          errBox.classList.remove('d-none');
        }
        return;
      }
      state.categoryFilter = 'All';
      state.searchQuery = '';
      state.currentIndex = 0;
      state.isFlipped = false;
      setFlash('success', 'Account created! Your 6 starter flashcards are ready.');
      navigate('dashboard');
    });
  }

  if (state.route === 'login') {
    bindPasswordToggles();
    document.getElementById('login-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('login-error');
      const res = authenticateUser(
        document.getElementById('login-email')?.value,
        document.getElementById('login-password')?.value
      );
      if (!res.ok) {
        if (errBox) {
          errBox.textContent = res.error;
          errBox.classList.remove('d-none');
        }
        return;
      }
      state.categoryFilter = 'All';
      state.searchQuery = '';
      state.currentIndex = 0;
      state.isFlipped = false;
      setFlash('success', `Welcome back, ${res.user.fullName}!`);
      navigate('dashboard');
    });

    document.getElementById('demo-quick-login-btn')?.addEventListener('click', () => {
      const demo = loginDemoUser();
      state.categoryFilter = 'All';
      state.searchQuery = '';
      state.currentIndex = 0;
      state.isFlipped = false;
      setFlash('success', `Signed in as ${demo.fullName}. Explore your 6 starter flashcards!`);
      navigate('dashboard');
    });
  }

  if (state.route === 'dashboard' && user) {
    bindDeckRegionEvents();

    document.getElementById('add-card-btn')?.addEventListener('click', () => openCardModal(null));

    document.getElementById('category-filter')?.addEventListener('change', (e) => {
      if (state.quizActive || state.quizSummary) {
        stopTimedQuiz({ showSummary: false });
      }
      state.categoryFilter = e.target.value;
      state.currentIndex = 0;
      state.isFlipped = false;
      refreshDashboardData();
      refreshDeckRegionDOM();
    });

    const searchInput = document.getElementById('card-search-input');
    const clearSearchBtn = document.getElementById('clear-search-btn');
    searchInput?.addEventListener('input', (e) => {
      if (state.quizActive || state.quizSummary) {
        stopTimedQuiz({ showSummary: false });
      }
      state.searchQuery = e.target.value;
      state.currentIndex = 0;
      state.isFlipped = false;
      clearSearchBtn?.classList.toggle('d-none', !state.searchQuery);
      refreshDashboardData();
      refreshDeckRegionDOM();
    });

    clearSearchBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      state.searchQuery = '';
      state.currentIndex = 0;
      state.isFlipped = false;
      clearSearchBtn.classList.add('d-none');
      refreshDashboardData();
      refreshDeckRegionDOM();
      searchInput?.focus();
    });

    document.getElementById('shuffle-deck-btn')?.addEventListener('click', () => {
      if (state.deckCards.length <= 1) return;
      state.deckCards = shuffleCopy(state.deckCards);
      state.currentIndex = 0;
      state.isFlipped = false;
      playStepSound(state.prefs.soundEnabled);
      if (state.quizActive) {
        startTimedQuiz();
      } else {
        refreshDeckRegionDOM();
      }
    });

    document.getElementById('auto-shuffle-switch')?.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      state.prefs = savePreferences({ autoShuffle: enabled });
      state.currentIndex = 0;
      state.isFlipped = false;
      refreshDashboardData({ applyAutoShuffle: true });
      playStepSound(state.prefs.soundEnabled);
      refreshDeckRegionDOM();
    });

    document.getElementById('timed-quiz-switch')?.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      if (enabled) {
        startTimedQuiz();
      } else {
        stopTimedQuiz({ showSummary: false });
      }
    });

    document.getElementById('sound-effects-switch')?.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      state.prefs = savePreferences({ soundEnabled: enabled });
      if (enabled) {
        playFlipSound(true);
      }
    });

    const catSelect = document.getElementById('card-category-select');
    const customCatInput = document.getElementById('card-custom-category-input');
    catSelect?.addEventListener('change', () => {
      if (!customCatInput) return;
      const isCustom = catSelect.value === '__custom__';
      customCatInput.classList.toggle('d-none', !isCustom);
      if (isCustom) customCatInput.focus();
    });

    document.getElementById('card-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = document.getElementById('card-modal-error');
      const selectedCat = catSelect?.value === '__custom__' ? customCatInput?.value : catSelect?.value;
      const payload = {
        category: selectedCat,
        question: document.getElementById('card-question-input')?.value,
        answer: document.getElementById('card-answer-input')?.value,
      };

      const res = state.editingCardId
        ? updateFlashcard(user.id, state.editingCardId, payload)
        : createFlashcard(user.id, payload);

      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.error;
          errEl.classList.remove('d-none');
        }
        return;
      }

      const savedCardId = res.card.id;
      const wasEditing = Boolean(state.editingCardId);
      state.editingCardId = null;

      cleanupModals();
      if (state.categoryFilter !== 'All' && state.categoryFilter !== res.card.category) {
        state.categoryFilter = 'All';
      }
      state.isFlipped = false;
      refreshDashboardData({ keepCardId: savedCardId, applyAutoShuffle: false });
      setFlash('success', wasEditing ? 'Flashcard updated.' : 'New flashcard added to your deck.');
      render();
    });

    document.getElementById('confirm-delete-btn')?.addEventListener('click', () => {
      if (!state.deletingCardId) return;
      const deleted = deleteFlashcard(user.id, state.deletingCardId);
      state.deletingCardId = null;
      cleanupModals();
      if (deleted) {
        state.isFlipped = false;
        refreshDashboardData({ applyAutoShuffle: false });
        setFlash('info', 'Flashcard deleted.');
      }
      render();
    });
  }

  if (state.route === 'profile' && user) {
    document.getElementById('profile-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('profile-error');
      const res = updateUserProfile(user.id, {
        fullName: document.getElementById('profile-name')?.value,
        bio: document.getElementById('profile-bio')?.value,
      });
      if (!res.ok) {
        if (errBox) {
          errBox.textContent = res.error;
          errBox.classList.remove('d-none');
        }
        return;
      }
      setFlash('success', 'Profile updated successfully.');
      render();
    });

    document.getElementById('password-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('password-error');
      const res = changeUserPassword(user.id, {
        currentPassword: document.getElementById('current-password')?.value,
        newPassword: document.getElementById('new-password')?.value,
        confirmPassword: document.getElementById('confirm-password')?.value,
      });
      if (!res.ok) {
        if (errBox) {
          errBox.textContent = res.error;
          errBox.classList.remove('d-none');
        }
        return;
      }
      setFlash('success', 'Password changed successfully.');
      render();
    });
  }
}

function render() {
  cleanupModals();
  const root = document.getElementById('app');
  if (!root) return;

  const user = getCurrentUser();
  if ((state.route === 'dashboard' || state.route === 'profile') && !user) {
    setFlash('warning', 'Please log in to access that page.');
    state.route = 'login';
    window.location.hash = '#/login';
    return;
  }

  if (state.route === 'dashboard' && user) {
    refreshDashboardData({ applyAutoShuffle: state.prefs.autoShuffle });
  }

  const flash = consumeFlash();
  let pageHtml = '';
  if (state.route === 'home') {
    pageHtml = renderHomeView(user, flash);
  } else if (state.route === 'register') {
    pageHtml = renderRegisterView(flash);
  } else if (state.route === 'login') {
    pageHtml = renderLoginView(flash);
  } else if (state.route === 'dashboard' && user) {
    pageHtml = renderDashboardView(user, flash);
  } else if (state.route === 'profile' && user) {
    pageHtml = renderProfileView(user, flash);
  }

  root.innerHTML = `
    ${renderNavbar(user, state.route)}
    ${pageHtml}
    ${renderFooter()}
  `;

  bindViewEvents(user);
}

function handleRouteChange() {
  clearQuizTimers();
  state.quizActive = false;
  state.quizSummary = null;
  state.quizLocked = false;
  state.route = getRouteFromHash();
  render();
}

function handleKeyboardShortcuts(e) {
  if (state.route !== 'dashboard') return;
  const tag = e.target?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
    return;
  }
  if (document.querySelector('.modal.show')) return;

  if (e.code === 'Space') {
    e.preventDefault();
    flipCurrentStudyCard();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    stepCard(-1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    stepCard(1);
  } else if (e.key === 'm' || e.key === 'M') {
    e.preventDefault();
    toggleCurrentMastered();
  }
}

function boot() {
  applyTheme(state.prefs.theme);
  ensureDemoAccount();
  state.route = getRouteFromHash();
  window.addEventListener('hashchange', handleRouteChange);
  window.addEventListener('keydown', handleKeyboardShortcuts);
  render();
}

boot();
