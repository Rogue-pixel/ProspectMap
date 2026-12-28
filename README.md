# ProspectMap

A full-stack lead discovery and sales pipeline CRM for finding, scoring, verifying, and tracking local businesses (such as gyms and dental clinics) on an interactive map.

## Live Deployment

* **Frontend (Vercel):** `https://prospectmap-frontend-rrggt5gsk-mohammed-taurez-khan-s-projects.vercel.app`
* **Backend API (Render):** `https://prospectmap-api-h5i2.onrender.com/api/v1`

> Note: The frontend link above is a deployment-specific Vercel URL. Once a permanent production domain is confirmed in Vercel (**Overview → Domains**), swap it in here and in the Render CORS/CSRF settings.

## Features

* **Authentication:** Login/logout flow protecting workspace data.
* **Discover Map:** Interactive map with radius selection (for example, `2 km`), **Locate**, **Fetch Here**, and **Clear** controls, plus search by business name, phone, or locality (e.g., Electronic City, Indiranagar, Koramangala, Malleshwaram).
* **Filtering & Scoring:** Filter leads by locality, category (e.g., Gyms, Dentists), and score tier (`All`, `Hot 60+`, `Warm 30-59`, `Low <30`) with distance and `0–100` score badges.
* **Fetch Fresh Leads:** Modal to pull live OpenStreetMap listings via the Overpass API—either for the **Current Radius** or **By Locality**—save them into Neon PostgreSQL, and score them.
* **Lead Verification Drawer (`LeadDrawer`):** Edit and persist field verification details per lead.
* **Pipeline Management:** Move leads across pipeline stages, including a `LOST` reason modal.
* **Analytics:** Pipeline and lead count summaries synced with the database.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite (hosted on Vercel) |
| Backend | Python 3.10.11, Django REST API (hosted on Render) |
| Database | Neon PostgreSQL |
| Data Source | OpenStreetMap (Overpass API) |

## Project Structure

* `frontend/` — React + Vite client application (configured as the Vercel Root Directory).
* Root / backend modules — Django backend API, lead scoring, Overpass fetcher, and PostgreSQL integration.

## Environment Variables

### Backend (Render)

| Variable | Value / Notes |
| --- | --- |
| `PYTHON_VERSION` | `3.10.11` |
| `CORS_ALLOWED_ORIGINS` | Live frontend origin with **no trailing slash** (e.g., `https://prospectmap-frontend-rrggt5gsk-mohammed-taurez-khan-s-projects.vercel.app`, comma-separated with `http://localhost:5173` for local dev) |
| `CSRF_TRUSTED_ORIGINS` | Same origin list as `CORS_ALLOWED_ORIGINS`, with **no trailing slash** |
| Database & Django config | Neon PostgreSQL connection settings and standard Django secret/host configuration as defined in the backend settings |

### Frontend (Vercel)

| Variable | Type | Value |
| --- | --- | --- |
| `VITE_API_URL` | `Config` | `https://prospectmap-api-h5i2.onrender.com/api/v1` |

*(Mark `VITE_API_URL` as `Config` rather than `Secret` in Vercel so the Vite production bundle can read it during build.)*

## Local Setup

### 1. Clone the repository

```bash
git clone [https://github.com/Rogue-pixel/ProspectMap.git](https://github.com/Rogue-pixel/ProspectMap.git)
cd ProspectMap
```

### 2. Run the Django backend

Create and activate a Python 3.10 virtual environment, install backend dependencies from your requirements file, configure your database and CORS environment variables to allow `http://localhost:5173`, then run migrations and start the server:

```bash
python manage.py migrate
python manage.py runserver
```

### 3. Run the React + Vite frontend

Open a second terminal, point `VITE_API_URL` in `frontend/.env` at your local Django API URL (typically `http://127.0.0.1:8000/api/v1`), and start Vite:

```bash
cd frontend
npm install
npm run dev
```

## Deployment Notes

* **Render (Backend):** Set `PYTHON_VERSION=3.10.11`. Always omit trailing slashes from `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`—Django's `corsheaders` check rejects origins ending in `/` (`corsheaders.E014`).
* **Vercel (Frontend):** Set **Root Directory** to `frontend`, **Framework Preset** to `Vite`, add `VITE_API_URL` as a `Config` variable, and trigger a redeploy after changing environment variables so the new value is compiled into the bundle.

## Known Limitations

* **Cold starts on Render free tier:** The backend sleeps after about 15 minutes of inactivity, so the first request after idle time typically takes around a minute to wake up.
* **Overpass API rate limiting (`429 Too Many Requests`):** Render's free tier routes outbound requests through shared IP addresses, which public OpenStreetMap Overpass servers often throttle. Sending a descriptive `User-Agent` header, spacing out queries/retries, or switching to a keyed Overpass provider reduces these failures.

## Author

Mohammed Taurez Khan ([@Rogue-pixel](https://github.com/Rogue-pixel))