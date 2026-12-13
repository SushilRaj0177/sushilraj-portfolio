# Sushil Raj · Portfolio

**English** · [日本語](README.ja.md)

Live at **[sushilraj.dev](https://sushilraj.dev)**.

My personal site. The page floats on a live ink simulation (WebGL2 stable fluids) that follows the cursor or finger, and the type around it inverts where the ink passes.

## What's in it

- **Ink:** five inks (墨 sumi, 藍 indigo, 緋 ember, 極光 aurora, 画素 pixels), a calm-to-storm slider and optional film grain. Pixels draws the ink as pixel art that drifts slowly from blue to sea green and back, with small sparkles twinkling where the ink is thick. The ink follows the cursor or a finger, a click or tap drops more, and scrolling stirs it up. Ink stirred up by scrolling fades in over a moment instead of appearing all at once, so it doesn't flicker
- **Light and dark:** it starts in light mode, where the ink is pigment on paper; in dark mode it glows
- **On computers:** a solid arrow cursor that names the action under it (visit, code, copy), buttons that fill with ink from where the pointer enters and lean toward it, a thin scroll rail in place of the browser's scrollbar, and numbered section tags that type themselves in
- **A wind chime (風鈴):** the contact section has a glass fūrin, drawn in 3D with three.js: a painted globe, a glass clapper and a paper strip. The pointer stirs the air around it, so it sways, the strip flutters, and the clapper rings against the glass; a click rings it with sound. three.js loads only on computers, in idle time
- **Phones:** their own layout, with a vertical name, a swipe carousel, a full-screen menu and an ink sheet. A finger that's scrolling leaves no trail (the scroll stirs the ink instead). On the ink at the top, a stroke that starts sideways, or a press and hold, keeps the page still so the finger can paint, whirls included
- **English and 日本語:** the site opens in Japanese for Japanese readers (a browser whose first language is Japanese, or one set to Japan's time zone that lists Japanese among its languages) and in English for everyone else. A button switches either way, and the choice is kept across the whole site, JADEN's page included
- **Japan:** a section on where my interest in Japan comes from. It started with stories (anime, manga and films), music, and the older stories: mythology, Shinto and folklore. What keeps me here is the language, the modern cityscapes and natural landscapes, and the way of life and the ideas underneath it. Each one has its kanji, brushed in from the top as it scrolls into view. I haven't been yet; I'm working towards an opportunity to study at Waseda, which would be my first time there
- **Sections:** seven projects, about, Japan, and contact, signed off with a name seal (判子) reading スシル
- **Scrolling:** besides stirring the ink, the name sinks back as you leave the top, headings rise into place, and the skill columns fade up

## Credits

### Original to this site

Concept, design and writing by **Sushil Raj**:

- A portfolio that floats on live ink, with type that inverts where the ink passes
- The five inks and their palettes, including Pixels: pixel art with a dithered look and twinkling sparkles that drifts between blue and sea green
- The phone gestures: a scrolling finger stirs the ink, while a sideways stroke or a press and hold paints it
- The glass wind chime (風鈴) hanging from the bar's divider, with its painted globe, clapper, paper strip, and the way the pointer's wind moves it
- The Japan thread: the section on where it comes from, the bilingual section tags, the name in katakana, the hanko seal that signs off the page, and the またね tab title
- All the words on the site, in English and Japanese

### Built on

- The ink is a fluid simulation using Jos Stam's *Stable Fluids* method ([SIGGRAPH 1999](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf)), run on the GPU as described in *GPU Gems*, chapter 38 ([Mark Harris, 2004](https://developer.nvidia.com/gpugems/gpugems/part-vi-beyond-triangles/chapter-38-fast-fluid-dynamics-simulation-gpu)). [Pavel Dobryakov's WebGL fluid simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) was the reference for running it in a browser.
- Libraries: [GSAP](https://gsap.com) and ScrollTrigger, [Lenis](https://github.com/darkroomengineering/lenis), and [three.js](https://threejs.org)
- Fonts: Geist and Geist Mono, Instrument Serif, Unbounded, Shippori Mincho B1, Zen Kaku Gothic New and M PLUS 1, all from [Google Fonts](https://fonts.google.com)
- The wind chime was modelled on photographs of real glass fūrin. The seal, tanzaku and seigaiha wave pattern are traditional Japanese designs.

## Run it

It's a single static page with no build step. Open `index.html`, or serve the folder:

```
python3 -m http.server 8000
```

GSAP, ScrollTrigger, Lenis and three.js load from CDNs, and the fonts from Google Fonts.

## Layout

```
index.html             the site
img/                   project screenshots
og.jpg                 the link preview image
favicon-32.png         tab icon (the page also carries it as SVG)
apple-touch-icon.png   home-screen icon
CNAME                  the custom domain, sushilraj.dev
sumi/                  Sumi's product page, with its Google Play beta sign-up
sumi/beta/             redirects to the sign-up on Sumi's page
sumi/privacy/          Sumi's privacy policy
original/              the first version of the site
jaden/                 JADEN's page: the real engine running in the browser (Pyodide), with its data
jaden/tools/           rebuilds jaden/py and jaden/data from a JADEN checkout
jaden/ROADMAP.md       features for JADEN's page that are planned but not built yet, such as a map you can zoom into
```
