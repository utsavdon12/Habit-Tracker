# Small Hours

**A quiet place to keep the promises you make to yourself.**

Small Hours is a dark, responsive habit tracker for building a steadier rhythm, one check-in at a time. It runs as a static web app with plain HTML, CSS, and JavaScript modules. There is no account, build step, framework, backend, or third-party request.

## Features

- **Make each habit your own.** Give it a name, one of 30 emoji icons, one of 20 colors, a category, a weekly target, and optional notes.
- **See your history at a glance.** Each habit has a Sunday-to-Saturday heatmap. The default view shows about three months; Full view shows two years. Today is outlined, future dates cannot be checked, and completed days use three color strengths to show that week’s progress toward its target.
- **Check in wherever you are.** Use the “done today” circle or select a past day in the heatmap. Your progress updates right away.
- **Understand your rhythm.** Statistics show each habit’s category, current and longest streak, 30-day rate, and a 12-week activity strip.
- **Keep your list flexible.** Edit habits, move them up or down, or delete them after an in-app confirmation.
- **Back up and restore.** Export your data as JSON. Import checks the entire file before asking to replace your current habits.
- **Print a light report.** Print styles switch to a light layout and include the Calendar, Statistics, and Manage views.
- **Use keyboard shortcuts.** Press `N` to add a habit. Press `1`–`5` to toggle today for the first five habits. Shortcuts pause while you type or while a dialog is open.
- **Get an optional nudge.** Browser notifications can remind you at a chosen time, skip habits already completed that day, and fire at most once per day. Reminders work only while the page is open.
- **Navigate with a keyboard or assistive technology.** Controls have labels, focus indicators, dialog focus handling, and keyboard support.

## Screenshots

These previews use sample habits.

### Calendar

![Small Hours calendar on desktop](screenshots/calendar-desktop.png)

![Small Hours calendar on a mobile screen](screenshots/calendar-mobile.png)

### Statistics

![Small Hours statistics on desktop](screenshots/statistics-desktop.png)

## How streaks and rates work

- A target of **7 days per week** uses daily streaks. An unchecked today does not break the current streak.
- A target of **1–6 days per week** uses weekly streaks. A week counts once it reaches its target; an unfinished current week does not break the current streak. These streaks are labeled in weeks.
- The **30-day rate** is completions divided by the expected number of completions for the target, capped at 100%. For a newer habit, the rate uses the days since the earlier of its creation date or first completion.
- Dates are stored as local `YYYY-MM-DD` values, so check-ins follow your local calendar rather than UTC.

## Your data and privacy

Habit data stays in this browser’s `localStorage`. Small Hours does not send it to a server. Data is specific to the browser and site origin you use, so it does not automatically sync between devices or between `localhost` and a published site. Export a JSON backup before changing browsers or origins, then import it on the other one.

Saved data uses schema version `1`. If the browser finds missing or invalid saved data, the app explains the issue and offers recovery actions; it does not silently replace the saved value.

## Run locally

JavaScript modules need an HTTP origin. From this project folder, start a static server:

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). Keep the server running while you use the app. Opening `index.html` directly as a `file:` URL can prevent the browser from loading its JavaScript module; if that happens, Small Hours displays a startup message.

## Publish

Small Hours can be published on any static web host. Serve `index.html`, `styles.css`, `app.js`, `domain.js`, and `storage.js` from the same site origin. There is no build command or server-side setup. The `tests` folder is for development and is not required to run the app.

## Run the tests

The tests use Node’s built-in test runner and cover date boundaries, DST, daily and weekly streaks, rates, heatmap intensity, import validation, and corrupted storage handling.

```sh
node --test
```
