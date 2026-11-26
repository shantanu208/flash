# FlashMind — Active Recall Flashcard Quiz Web App

FlashMind is a pure client-side flashcard study and quiz web application built with **HTML5**, **CSS3**, **Bootstrap 5 (CDN)**, **Vanilla JavaScript**, and browser **`localStorage`**.

## Key Features

- **Apple "Liquid Glass" Frosted UI**: Translucent glass cards (`backdrop-filter: blur(18px)`), rounded `22px` corners, floating ambient gradient orbs, and an iOS-style **Dark / Light Mode** sliding toggle switch in the navbar.
- **Client-Side Auth & Profile (`localStorage`)**:
  - User Registration (Full Name, Email, optional Study Goal / Bio, salted password hash) that automatically seeds **6 starter flashcards** across *Programming*, *Science*, and *General Knowledge*.
  - Login screen with a 1-click **Demo Quick Login** button (`demo@flashmind.app`).
  - Editable **User Profile** page displaying account details, total cards, mastered count, mastery percentage, and per-category progress breakdown.
- **Interactive Flashcard Dashboard**:
  - Smooth 3D card flip (`Show Answer` / `Show Question`, card click, or `Spacebar`).
  - `Previous` / `Next` navigation (`Left` / `Right` arrow keys) with live card counter.
  - Full CRUD modals to **Add**, **Edit**, and **Delete** flashcards immediately in `localStorage`.
  - **Mark Mastered** toggle (`M` shortcut) with live mastery progress bar.
  - Category filter dropdown, live keyword search bar, and manual Shuffle button.
  - Three iOS sliding toggle switches (`#34C759` green):
    - **Auto-Shuffle**
    - **15s Timed Quiz Mode** (15-second per-card countdown, urgency bar, scoring, and end-of-quiz summary)
    - **Sound Effects** (Web Audio API feedback tones)

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. To build for production:

```bash
npm run build
```
