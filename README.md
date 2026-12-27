# Side A Records

[Live catalog](https://side-a-records.groove-archive.workers.dev) · [Local products](https://side-a-records.groove-archive.workers.dev/api/products) · [Partner response](https://side-a-records.groove-archive.workers.dev/api/partner)

Side A is a vinyl shop with its own inventory and a read-only view of Side B. Side A tracks the total number of copies and their retail value. Both figures use local inventory only. Search both catalogs by title, artist or genre and sort by title, price or stock.

| Role | Student | ID | Live application | Repository |
| --- | --- | --- | --- | --- |
| This shop | Okan Ozkan | 79841 | [Side A](https://side-a-records.groove-archive.workers.dev) | [Source](https://github.com/vistula-team-project-79841/side-a-records) |
| Partner | Alper Tunc Ortak | 79822 | [Side B](https://side-b-records.pressing-room.workers.dev) | [Partner source](https://github.com/vistula-team-project-79822/side-b-records) |

## Try the integration

1. Open both sites. The **Our records** section in one shop matches **Partner records** in the other.
2. On Side A, select **Add record**. Use an editor key on the live site or run the local demo below for unrestricted editing. Only local cards have pencil and delete controls.
3. On Side B, click **Refresh** beside Partner records. Change the stock on Side A, refresh Side B and check the new quantity. Delete the test record and refresh again.
4. Repeat in the other direction. Both shops can use the same numerical ID because each owns a separate catalog.

![Side A live catalog with local and partner records](docs/catalog-1360.png)

[Mobile screenshot](docs/catalog-390.png) · [Local test with the other server stopped](docs/partner-offline.png)

## Architecture

```mermaid
flowchart LR
    UA["Side A web UI"] -->|"Local CRUD and partner reads"| A["Side A Worker"]
    UB["Side B web UI"] -->|"Local CRUD and partner reads"| B["Side B Worker"]
    A -->|"SQL"| DA[("Side A D1")]
    B -->|"SQL"| DB[("Side B D1")]
    A -->|"HTTPS GET /api/products"| B
    B -->|"HTTPS GET /api/products"| A
```

The browser requests two endpoints on its own origin in parallel. The Worker reads its own D1 database for `/api/products`. For `/api/partner` it requests the partner's local collection over HTTPS, validates the shop and each row, and returns JSON. It never sends an editor key to the partner. Local collections exclude partner products to prevent recursive calls. Each deployment binds one D1 database.

After 3 seconds, a connection error, an invalid response or an unexpected status, the partner route returns HTTP 503. The local list and editing remain available. **Try again** reloads the remote list without restarting the application.

## Run locally

Use Node.js 24 and npm. The lockfile pins Wrangler. Local development uses a persistent SQLite database under `.wrangler/state` and needs no Cloudflare login. The first run applies the migration and inserts four records. Later starts keep existing edits.

In one terminal, run the following commands.

```sh
git clone https://github.com/vistula-team-project-79841/side-a-records.git
cd side-a-records
npm ci
npm test
npm run dev
```

Open [local Side A](http://127.0.0.1:8787). In another terminal, start [local Side B](http://127.0.0.1:8788).

```sh
git clone https://github.com/vistula-team-project-79822/side-b-records.git
cd side-b-records
npm ci
npm run dev
```

Stop the second process with Ctrl+C and refresh the partner list to test the outage. Restart it and click **Try again**. The development command injects `LOCAL_DEMO=yes` on loopback only. Never expose this local server or set that variable on a public Worker.

## REST contract

Every request uses the site's own base URL. Reads are public. Writes require JSON and a shop-specific bearer key in production. DELETE has no request body. IDs are local positive integers.

| Method | Path | Success | Meaning |
| --- | --- | --- | --- |
| GET | `/api/products` | 200 | All local records |
| GET | `/api/products/{id}` | 200 | One local record |
| POST | `/api/products` | 201 | Created record with ID and Location header |
| PUT | `/api/products/{id}` | 200 | Replace all editable fields |
| DELETE | `/api/products/{id}` | 204 | Empty response |
| GET | `/api/partner` | 200 | Validated partner collection |

The collection envelope contains `shop` and `products`. Fields `title` and `artist` have 1–80 characters each, and `genre` has 1–32. Money uses whole grosze in `priceCents` (1–9,999,999). For example, 8700 means 87.00 PLN. Stock is an integer from 0 to 9999. The artwork index `cover` runs from 1 to 8. The server assigns `id`.

### Read each source

```sh
BASE=https://side-a-records.groove-archive.workers.dev
curl -sS "$BASE/api/products"
```

```json
{
  "shop": "Side A",
  "products": [
    {
      "id": 1,
      "title": "Solar Drift",
      "artist": "Mira Vale",
      "genre": "Ambient",
      "priceCents": 12900,
      "stock": 12,
      "cover": 1
    },
    {
      "id": 2,
      "title": "Blue Hour",
      "artist": "The North Line",
      "genre": "Jazz",
      "priceCents": 9900,
      "stock": 7,
      "cover": 2
    },
    {
      "id": 3,
      "title": "Soft Focus",
      "artist": "June Fields",
      "genre": "Indie",
      "priceCents": 11900,
      "stock": 4,
      "cover": 3
    },
    {
      "id": 4,
      "title": "Signal Path",
      "artist": "Orbit Club",
      "genre": "Electronic",
      "priceCents": 14500,
      "stock": 9,
      "cover": 4
    }
  ]
}
```

```sh
curl -sS "$BASE/api/partner"
```

```json
{
  "shop": "Side B",
  "products": [
    {
      "id": 1,
      "title": "Afterglow",
      "artist": "Elio Park",
      "genre": "Soul",
      "priceCents": 10900,
      "stock": 6,
      "cover": 5
    },
    {
      "id": 2,
      "title": "Tidal Loop",
      "artist": "Aster Lane",
      "genre": "House",
      "priceCents": 13500,
      "stock": 11,
      "cover": 6
    },
    {
      "id": 3,
      "title": "Wild Bloom",
      "artist": "Noa Rivers",
      "genre": "Folk",
      "priceCents": 8900,
      "stock": 3,
      "cover": 7
    },
    {
      "id": 4,
      "title": "Night Shift",
      "artist": "Chrome Atlas",
      "genre": "Disco",
      "priceCents": 12500,
      "stock": 8,
      "cover": 8
    }
  ]
}
```

### Create, read, update and delete

The examples use the local demo. On the live site use the HTTPS base and provide the editor key privately through the shell environment. Never commit that key. Replace 5 with the ID returned by POST.

```sh
BASE=http://127.0.0.1:8787
curl -i -X POST "$BASE/api/products" \
  -H "Authorization: Bearer $EDITOR_KEY" -H 'Content-Type: application/json' \
  -d '{"title": "Arcade Echo", "artist": "May Lake", "genre": "Jazz", "priceCents": 8700, "stock": 4, "cover": 6}'
```

```json
{"id": 5, "title": "Arcade Echo", "artist": "May Lake", "genre": "Jazz", "priceCents": 8700, "stock": 4, "cover": 6}
```

```sh
ID=5
curl -sS "$BASE/api/products/$ID"
```

```json
{"id": 5, "title": "Arcade Echo", "artist": "May Lake", "genre": "Jazz", "priceCents": 8700, "stock": 4, "cover": 6}
```

```sh
curl -i -X PUT "$BASE/api/products/$ID" \
  -H "Authorization: Bearer $EDITOR_KEY" -H 'Content-Type: application/json' \
  -d '{"title": "Arcade Echo", "artist": "May Lake", "genre": "Jazz", "priceCents": 8700, "stock": 2, "cover": 6}'
```

```json
{"title": "Arcade Echo", "artist": "May Lake", "genre": "Jazz", "priceCents": 8700, "stock": 2, "cover": 6, "id": 5}
```

```sh
curl -i -X DELETE "$BASE/api/products/$ID" -H "Authorization: Bearer $EDITOR_KEY"
```

A successful deletion returns HTTP 204 with no body. A subsequent GET returns HTTP 404.

```json
{"error":"Record not found"}
```

Invalid fields return 400, an absent or incorrect live editor key returns 401, an unsupported method returns 405 and an incorrect request media type returns 415. An unavailable partner returns 503.

```json
{"shop":"Side B","error":"Partner catalog unavailable"}
```

## Maintenance

- Run `npm test` to test CRUD on an in-memory SQLite fixture, input validation, authorization, read-only partner access, timeouts and invalid upstream responses.
- The [Worker](src/worker.js) handles requests. The [web interface](public/catalog.js) renders user data using text nodes. The [migration](migrations/0001_products.sql) defines the schema. Add a new numbered migration for schema changes.
- For an existing deployment, run `npm ci`, `npx wrangler login`, and `npx wrangler whoami`. Verify the correct account and D1 binding in `wrangler.json` before running `npm run deploy`. This applies pending remote migrations and deploys this Worker only. Pushing to GitHub alone does not publish a release.
- For a new environment create a dedicated database with `npx wrangler d1 create side-a-records-db`, set its ID in `wrangler.json` and update `PARTNER_URL` and the partner link in `public/index.html`. Run `npm run deploy` and set or rotate the production secret with `npx wrangler secret put EDITOR_KEY`. Writes stay disabled until a key exists.
- Keep both Workers, their public routes and D1 databases active until grading is complete. Compare [this partner response](https://side-a-records.groove-archive.workers.dev/api/partner) with [the supplier collection](https://side-b-records.pressing-room.workers.dev/api/products) after each release.

The eight cover designs are local SVG files. DM Sans and Space Grotesk are bundled with their licenses in `public/`.
