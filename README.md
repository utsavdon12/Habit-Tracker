# Small Hours

Small Hours is a private, local-first habit tracker. Your habits and check-ins stay in this browser’s local storage. It runs with plain HTML, CSS, and JavaScript modules and has no framework, build step, backend, or network dependency.

## Run it

JavaScript modules need an HTTP origin. From this folder, start a local static server:

```sh
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). You can use any static file server instead. Opening `index.html` directly as a `file:` URL may prevent the browser from loading ES modules.

## Use it

- Add habits with an icon, color, category, weekly target, notes, and an optional reminder.
- Tap the circle or any past calendar cell to toggle a completion. Future days stay disabled.
- Use the Full view switch for two years of history; the default shows three months and scrolls to the newest week.
- Edit, reorder, and delete habits in Manage. Deletion asks for confirmation.
- Export a JSON backup or validate and restore one with Import. The app confirms before replacing saved data.
- Reminders use browser notifications and can fire only while the page is open.
- Press `N` to add a habit, or `1` through `5` to toggle today for the first five habits. Shortcuts pause while typing or while a dialog is open.

## Data and tests

The browser key is `small-hours.data`. Its JSON value has `schemaVersion: 1`, a `habits` list, and a `remindersFired` object. Dates are stored as local `YYYY-MM-DD` strings. If the saved value is missing or invalid, the app explains the problem and offers explicit recovery actions rather than replacing it on startup.

Run the domain and import validation tests with Node’s built-in test runner:

```sh
node --test
```

