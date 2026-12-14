# PlotMapper GIS

**Self-hosted WebGL cemetery mapping, plot inventory management, Right of Interment (ROI) deeds, burial registry, and public Walk-to-Plot memorial directory.**

PlotMapper GIS gives municipal, non-profit, and community cemeteries a modern spatial management workspace and visitor grave-finder portal—powered by **MapLibre GL JS**, **Next.js**, and **SQLite / Prisma** with **zero paid map API keys required**.

![PlotMapper GIS — Staff GIS Admin Workspace & Plot Inspector](./docs/screenshots/staff-gis-workspace.jpg)

---

## Visual Tour

### 1. Public Visitor Grave Search & Memorial Portal (`/`)
Visitors can search burials by surname, given name, maiden name, year, cemetery section, or **Veterans Honor Roll (`★`)**, or switch to **Available Plots** to browse open pre-need inventory on high-resolution satellite imagery.

![Public Visitor Grave Search & Memorial Portal](./docs/screenshots/public-memorial-portal.jpg)

---

### 2. Obstacle-Aware Walk-to-Plot Navigation
Selecting any memorial or plot automatically selects the closest configured cemetery entrance gate and generates a turn-by-turn **Walk-to-Plot** route along driveways and row walkways—never routing across graves.

![Walk-to-Plot Directions & Digital Memorial Tribute](./docs/screenshots/walk-to-plot-navigation.jpg)

---

### 3. 3-Pane Staff GIS Admin Workspace & Plot Inspector (`/adminpanel`)
Manage sections, plot polygons, pricing, availability statuses (`Available`, `Reserved / Deeded`, `Occupied`, `Hold / Maintenance`), headstone photographs, **Right of Interment (ROI)** certificates, and multiple interments per space from a unified WebGL studio.

![Staff GIS Workspace & Plot Inspector](./docs/screenshots/staff-gis-workspace.jpg)

---

### 4. Batch Plot & Row Grid Generator
Survey and generate angled blocks of numbered graves directly over satellite imagery at 60 FPS before committing to the database. Anchor an origin point or draw a 2-point row baseline to automatically calculate compass bearing and column counts, with live spatial overlap detection.

![Batch Plot & Row Grid Generator with Live Ghost Preview](./docs/screenshots/batch-grid-generator.jpg)

---

### 5. Site & Cemetery Configuration Studio (`/adminpanel/settings`)
Point PlotMapper GIS at **any cemetery in the world** without editing code. Search by cemetery name, street address, or GPS coordinates, drag the 4-corner **Reset View** map framing box, drop and label multiple entrance gate pins, and configure visitor contact details.

![Site & Cemetery Configuration Studio](./docs/screenshots/site-configuration.jpg)

---

## Key Features

- **Zero Map API Keys Required**: Streams Esri World Imagery satellite tiles and MapLibre vector glyphs out of the box—no Mapbox or Google Maps billing account needed.
- **Real-World Geodesic Plot Geometry**:
  - High-accuracy WGS84 feet-to-degree polygon projection (`widthFt × lengthFt` rotated to any `0°–360°` compass bearing).
  - Real-time polygon collision detection (Separating Axis Theorem) prevents plots or section boundaries from accidentally overlapping during creation, drag-to-move, resizing, or CSV import.
  - Built-in **2-Point Survey Tape** on the map toolbar measures real-world distances (`ft` / `m`) and compass bearings.
- **Flexible Numbering & Layout Templates**:
  - Supports single row-graves, 2/4/6/8-grave numbered family lots, cremation urn gardens, and mausoleum crypt bays.
  - Alphabetic (`A, B, C...`) or numeric (`1, 2, 3...`) row labels with standard (`1 → N`) or serpentine numbering.
- **Deeds, Burials & Headstone Photos**:
  - Issue and edit **Right of Interment (ROI)** deeds with owner contact details and consideration amounts.
  - Record full casket burials, cremations, urn inurnments, and crypt entombments with epitaphs, obituaries, maiden names, funeral home notes, and military veteran branches.
  - Upload plot and headstone photos from desktop or mobile field devices (client-side image compression + server-side magic-byte verification).
- **Portable GIS & Spreadsheet Data**:
  - **One-Click GeoJSON Export** compatible with **QGIS** and **ArcGIS**.
  - **Round-Trip CSV Export & Bulk CSV Import** supporting plot attributes, burial records, and ROI deeds with downloadable CSV templates and formula-injection protection.
- **Role-Based Staff Authentication & Hardened Security**:
  - Supports `ADMIN`, `SEXTON`, and `TRUSTEE` staff roles.
  - Built-in `scrypt` password hashing, signed `HttpOnly` session cookies, per-IP/account login rate limiting, and strict `Content-Security-Policy` headers.
  - Public API responses automatically strip internal plot notes and private deed holder contact data.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router, Turbopack) + React 19 + TypeScript |
| **GIS & WebGL Engine** | MapLibre GL JS v6 + custom WGS84 geodesic & visibility-graph routing engine |
| **Database & ORM** | SQLite (`@libsql/client`) + Prisma ORM v7 |
| **Styling & Icons** | Tailwind CSS v4 + Lucide Icons |
| **Authentication** | Node `crypto.scrypt` + HMAC-SHA256 `HttpOnly` cookies |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20.9+** (Node.js 22 LTS recommended)
- **npm**

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/ericksoncl23/cemetery-plot-mapper.git
cd cemetery-plot-mapper
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and set an `AUTH_SECRET` and your initial administrator login:

```bash
cp .env.example .env
```

```env
DATABASE_URL="file:./prisma/dev.db"
AUTH_SECRET="replace-with-a-random-32-plus-character-secret"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="change-this-initial-password"
```

*(On Windows PowerShell, use `Copy-Item .env.example .env`.)*

### 3. Initialize SQLite Schema & Load Sample Demo Data

```bash
npx prisma generate
npm run db:push
npm run db:seed
```

> **Tip:** `npm run db:seed` loads a generic **Sample Memorial Cemetery** (`Sections A–D` and `Community Mausoleum`) so you can explore every feature right away.
>
> **Warning:** the seed script uses a forced reset. It deletes existing cemeteries, sections, plots, deeds, and interments before loading the demo data. Do not run it against a database you intend to keep.

Once signed into `/adminpanel`, open **Config (`/adminpanel/settings`)** to move the map to your real cemetery and click **Sections → Clear All Sections & Plots** to start mapping on a clean canvas.

### 4. Start the Development Server

```bash
npm run dev
```

### Developer Commands

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve an existing production build |
| `npm run lint` | Run the configured ESLint checks |
| `npm run db:push` | Sync `prisma/schema.prisma` to the configured SQLite database |
| `npm run db:seed` | Force-reset the database and load the sample cemetery (destructive) |

There is currently no repository-defined automated test script.

---

## Application Routes

| Route | Access | Purpose |
| :--- | :--- | :--- |
| `http://localhost:3000/` | Public | Visitor Grave Search, Digital Memorials, Available Plots & Walk-to-Plot Directions |
| `http://localhost:3000/login` | Public | Staff / Sexton / Trustee Sign-In |
| `http://localhost:3000/adminpanel` | Staff | Interactive GIS Map Workspace, Batch Plot Editor, Plot Inspector, CSV Import & GeoJSON/CSV Export |
| `http://localhost:3000/adminpanel/settings` | Admin | Cemetery Location Geocoder, Draggable Reset View Bounds, Entrance Gate Pins & Visitor Profile |

---

## Production Deployment, Updates & Backups

See **[INSTALL.md](./INSTALL.md)** for a complete production deployment and operations guide covering:

1. **Rocky Linux 9 + Systemd + Nginx Reverse Proxy** (with SELinux configuration and `/api/auth/login` edge rate limiting)
2. **Let's Encrypt HTTPS** via Certbot with automatic renewal
3. **Zero-Data-Loss Updates** (`update-cemetery` helper script preserving live SQLite data and uploaded headstone photos)
4. **Automated Daily Backups & Disaster Recovery** (`backup-cemetery` online transactional SQLite `.backup` + uploaded photos + `.env` archive, integrity verification, same-server rollback, and bare-metal restore to a new server)
