# Taskflow

Mobile-first personal task and workout tracker PWA.

## Run locally

From this folder, start the backend and frontend together:

```powershell
npm start
```

Then open `http://localhost:4173` in a browser. On a phone, serve the folder from HTTPS or use a local-network HTTPS host, then choose **Add to Home screen**.

The app runs at `http://localhost:4173`. Data is stored in `taskflow.db` using SQLite and is also cached in browser `localStorage` as a fallback.
