# PlotMapper GIS

Modern WebGL cemetery mapping, inventory management, Right of Interment (ROI) deeds, burial registry, and public Walk-to-Plot memorial search inspired by **PlotBox**, **Cemify**, and **Chronicle**.

## Core Capabilities

- **Interactive MapLibre GL GIS Workspace (`/adminpanel`)**:
  - High-resolution Satellite, Street, and CAD Blueprint basemap switcher with zero API keys required.
  - Color-coded vector plot polygons (`Available`, `Reserved / Deeded`, `Occupied`, `Hold / Maintenance`), dashed section boundaries, zoomed headstone surname & Veteran (`★`) labels, and hover popups.
  - Built-in **2-Point Survey Tape** to measure real-world distances (ft / m) and compass bearings.
- **Batch Plot & Row Grid Generator**:
  - Pick an origin point on the map or use **2-Point Road Align** along a cemetery lane/headstone row to automatically set compass bearing and column count.
  - Live 60fps ghost polygon preview on satellite imagery before saving.
  - Supports standard lawn blocks, 2/4/6-grave family lots, cremation urn gardens, veterans courts, and serpentine/standard numbering.
- **Plot Inspector, Deeds & Interments**:
  - Reshape/rotate individual plot polygons, update pricing/monument specs, issue **Right of Interment (`ROI`)** deeds, and record multiple interments per companion/urn space.
- **Public Visitor Grave Search & Memorial Portal (`/`)**:
  - Search decedents by name, maiden name, year, section, or **Veterans Honor Roll**.
  - View digital memorials, epitaphs, and obituaries, browse pre-need available plots, and get **Walk-to-Plot** directions from the Main Entrance Gate.
- **GIS & Ledger Exports**:
  - One-click **GeoJSON** export (compatible with QGIS / ArcGIS) and **CSV** spreadsheet export.

## Getting Started

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

Open `http://localhost:3000` for the **Public Grave Search Portal** and `http://localhost:3000/adminpanel` for the **Staff GIS Admin Workspace**.

## Deployment, Updates, Backup & Restore

See [INSTALL.md](./INSTALL.md) for Rocky Linux 9 + Nginx + Let's Encrypt deployment, update scripts, and **Section 10: Full Backup & Restore Procedures** (consistent SQLite snapshots, uploaded headstone photos, `.env` secrets, automated daily backups, off-site copies, same-server rollback, and full bare-metal disaster recovery).
