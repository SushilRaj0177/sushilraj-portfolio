# JADEN page: features for later

Ideas for [sushilraj.dev/jaden](https://sushilraj.dev/jaden/) that are worth building but are not built yet. Each one
says what it is, what "done" means, and how it could be built.

## 1. A map of Japan you can zoom into

### What it is

The map of Japan behind the page is drawn from 191,100 points, one for each registered town in MLIT's list, with the
prefecture and municipal borders. It can be looked at, but not explored. This feature lets the visitor zoom in, with a
pinch or the mouse wheel, from all of Japan down to a single block. What the map shows changes with the zoom level:
prefectures first, then municipalities, towns and streets, and at the closest zoom the buildings and the public places
among them.

### What "done" means

A visitor can zoom in on a public place they know (their station, their ward office, the school they went to, a
hospital, a shrine) and recognise it at once. That needs:

- **Position:** streets and buildings drawn from surveyed data, so a building sits on its own street. A public place
  is marked on its own building or block, not the one next to it.
- **Names:** every public place carries the name it is registered under, in Japanese. On the English page the romaji
  sits under it, as it does for town names in the map's readout now.
- **Detail at the closest zoom:** streets, railways, water and building outlines; 丁目 and block (街区) numbers, so
  a visitor can find their own block; house numbers where the municipality uses 住居表示.
- **Smoothness:** panning and zooming keep up with the screen on a mid-range phone (an iPhone 12, a Pixel 6). A tile
  that is still loading shows the coarser level under it, never a blank square.
- **Look:** still this page: dark, with the jade light of the town points, never a generic street map. At the widest
  zoom it is the map that is there now; zooming in, the points gather into streets.
- **Cost to the page:** nothing extra loads until the visitor starts to zoom or presses a button to explore the map.
  The page's Lighthouse scores stay where they are.
- **Accessibility:** + and − zoom, the arrow keys pan, and a button goes back to all of Japan. A visitor who asks for
  less motion gets jumps instead of flights. Every place on the map can also be found through the address search,
  which is the way in for a screen reader.
- **Credits:** the sources are credited at every zoom level (出典：国土地理院, and the others used).

### What each zoom level shows

| Zoom (web map levels) | Scale | What is drawn | How it looks |
| :--- | :--- | :--- | :--- |
| 4–6 | All of Japan | The 191,100 town points; prefecture borders and names | The map that is there now |
| 7–9 | A region or prefecture | Municipal borders and names, main railways, expressways | The points thin out, the borders brighten |
| 10–12 | A city | Town (町丁目) boundaries and names, main roads, stations | The points gather onto the street grid |
| 13–15 | A neighbourhood | Every street, railway, river and park; building outlines; public places with their names; block numbers | Lit outlines; public places as points of light |
| 16–18 | A block | Buildings, in 3D where PLATEAU covers the city; house numbers where 住居表示 is used; a card for each public place with its registered address | The most detail, still dark and jade |

### Where the data can come from

Check each dataset's terms before using it: most are open with credit, but some of 国土数値情報 are not open for
commercial use.

- **The base map** (streets, railways, water, buildings, place names): GSI's vector tiles (the ones
  地理院地図Vector draws), made by the national mapping agency, covering all of Japan, free to use with credit.
  The fallback is OpenStreetMap as a PMTiles file from Protomaps (ODbL, whose share-alike terms apply to a database
  made from it).
- **Towns:** MLIT's 位置参照情報 at 大字・町丁目 level, which the map already uses. Its 街区 level gives each block's
  point and number; JADEN already reads it (`jaden data fetch-blocks`).
- **Town boundaries:** e-Stat's census small-area boundaries (国勢調査 町丁・字等別境界, 2020).
- **House numbers:** the Digital Agency's Address Base Registry (アドレス・ベース・レジストリ), whose 住居表示 data,
  and the 地番 data for part of the country, come with positions. Open data, with credit.
- **3D buildings:** MLIT's PLATEAU city models, for the cities they cover.
- **Public places:** 国土数値情報's public facilities (P02), schools (P29), medical institutions (P04), welfare
  facilities (P14), railways and stations (N02) and municipal offices (P05), plus the welfare and medical facility
  lists that JADEN's two blind tests were run on. Each place can show its registered address and how JADEN reads it,
  which ties the map back to the engine.

### How it could be built

- **The renderer:** MapLibre GL JS (open source, BSD-3-Clause), loaded only when the visitor starts to zoom, with a
  style written in the page's colours. Today's town-point field becomes a MapLibre custom WebGL layer, so the widest
  zoom looks as it does now and gives way to the vector map as the visitor zooms in. The alternative, growing
  `field.js` into a tile renderer (tile loading, vector-tile decoding in a worker, polygon triangulation, Japanese
  label placement without overlaps), is much more work for the same result.
- **JADEN's own layers** (towns, boundaries, blocks, public places): built into vector tiles with tippecanoe and packed
  into PMTiles files, which the browser reads straight from static hosting with range requests. GitHub refuses
  files over 100 MB and a Pages site is limited to about 1 GB, so the tiles belong on object storage with CORS
  (Cloudflare R2, for example).
- **Japanese names:** MapLibre can draw Japanese with the device's own font (its `localIdeographFontFamily` option),
  so only a small set of Latin glyphs has to be served, not Japanese ones.
- **From search to place:** the engine already runs in the page, and it has a point for every town and 丁目 (and for
  every block, once that data is loaded). A visitor types an address they know, JADEN normalises and verifies it, and
  the map flies there; that is the quickest way to find a familiar place. A link can open the map at a place
  (`?at=35.6586,139.7454,16`).
- **Phones:** the map opens full screen from a button, so a pinch never fights the page's scroll; closing it returns
  the visitor to where they were.

### Steps

1. **Prototype:** MapLibre with GSI's vector tiles in the page's style. Zoom from all of Japan to one Tokyo block, and
   measure the frame rate and the data loaded on a mid-range phone.
2. **JADEN's layers:** towns, boundaries, blocks and public places, each public place with a card showing its
   registered address and JADEN's reading of it.
3. **The handover:** the town points turning into streets as the visitor zooms in, and the Kyoto street scene
   becoming a place on the same map.
4. **Search and links:** fly to a typed address; links that open the map at a place.
5. **Finish:** the performance budget, the keyboard and screen-reader path, credits, and what happens when tiles fail
   to load (the town-point map stays).

### Open questions

- **Hosting:** who serves the tiles and at what cost, and whether GSI's tile server may be used directly at the page's
  traffic.
- **Data size:** block and house-number points for all of Japan run to millions of rows, so they have to be tiled and
  loaded only near where the visitor is looking.
- **Density:** central Tokyo at zoom 15 has more names than fit on a screen. Which ones to show is a design question as
  much as a technical one.
- **Low-end phones:** GPU memory with many tiles open.
- **Licences:** mixing OpenStreetMap into a dataset brings in ODbL's share-alike terms; keeping GSI and the
  government's open data apart from OSM avoids that.
