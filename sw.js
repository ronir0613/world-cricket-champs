/* Offline support. Network first, so updates always show when online;
   the cache is only used when the network is unavailable. */
const CACHE = "wcc-v76";
const CORE = [ /* tools/build.mjs writes the real list into the build */
  "./",
  "index.html",
  "app.css",
  "cwc27.css",
  "features.css",
  "shell.css",
  "pro.css",
  "pro.js",
  "competitions.css",
  "competitions-ui.js",
  "news-feed.js",
  "game/headlines.js",
  "game/teams.js",
  "game/competitions.js",
  "game/series.js",
  "game/game.css",
  "game/nets.js",
  "game/ball.js",
  "game/press-time.js",
  "game/world.js",
  "game/grounds.js",
  "game/crowd.js",
  "game/world-grounds.js",
  "game/figure.js",
  "vendor/three/three.module.min.js",
  "vendor/three/addons/loaders/GLTFLoader.js",
  "vendor/three/addons/libs/meshopt_decoder.module.js",
  "vendor/three/addons/utils/BufferGeometryUtils.js",
  "game/players.js",
  "assets/players/player.gltf",
  "assets/players/player.bin",
  "assets/players/body_dark.webp",
  "assets/players/body_light.webp",
  "assets/players/body_normal.webp",
  "assets/players/body_rough.webp",
  "assets/players/eye.webp",
  "assets/players/hair.webp",
  "assets/players/hair_normal.webp",
  "assets/players/hair_parted.gltf",
  "assets/players/hair_parted.bin",
  "assets/players/hair_buzzed.gltf",
  "assets/players/hair_buzzed.bin",
  "assets/players/beard.gltf",
  "assets/players/beard.bin",
  "assets/players/anims.glb",
  "assets/players/bat.glb",
  "game/bowler.js",
  "game/batter.js",
  "game/rig.js",
  "game/squad-nets.js",
  "assets/players/rig/clips.json",
  "assets/players/rig/character.glb",
  "assets/players/rig/anim_batting.glb",
  "assets/players/rig/anim_bowling.glb",
  "assets/players/rig/anim_fielding.glb",
  "assets/props/bat.glb",
  "assets/props/ball.glb",
  "assets/props/stumps.glb",
  "assets/props/bails.glb",
  "assets/props/dugout_props.glb",
  "game/venue-preview.js",
  "game/movement-lab.js",
  "vendor/three/addons/loaders/FBXLoader.js",
  "vendor/three/addons/libs/fflate.module.js",
  "vendor/three/addons/curves/NURBSCurve.js",
  "vendor/three/addons/curves/NURBSUtils.js",
  "assets/players/cricketer/bowler.fbx",
  "assets/players/cricketer/skin.webp",
  "assets/players/cricketer/skin_n.webp",
  "assets/players/cricketer/shirt.webp",
  "assets/players/cricketer/shirt_n.webp",
  "assets/players/cricketer/trousers_n.webp",
  "assets/players/cricketer/shoes.webp",
  "assets/players/cricketer/shoes_n.webp",
  "assets/players/cricketer/eye.webp",
  "assets/players/cricketer/teeth.webp",
  "assets/players/cricketer/hair_n.webp",
  "assets/sfx/bat_hit.mp3",
  "assets/sfx/cheer_big.mp3",
  "assets/sfx/cheer_small.mp3",
  "assets/sfx/crowd_ambience.mp3",
  "cwc27.js",
  "story-mode.js",
  "story-ui.js",
  "story.css",
  "career-mode.js",
  "career-mode.css",
  "game/career/models.js",
  "game/career/states.js",
  "game/career/store.js",
  "game/career/backdrops.js",
  "game/career/repository.js",
  "game/career/india-map-data.js",
  "game/career/phone-3d.js",
  "game/career/schedule.js",
  "game/cwc-season.js",
  "game/squads.js",
  "game/match-sim.js",
  "game/career/life.js",
  "game/career/feed.js",
  "game/career/insignia.js",
  "game/career/music.js",
  "assets/props/phone.glb",
  "game/story/story-state.js",
  "game/story/story-data.js",
  "game/story/teams.js",
  "game/story/hero-plan.js",
  "game/story/brands.js",
  "game/story/spots.js",
  "game/story/story-stage.js",
  "game/story/story-novel.js",
  "game/story/rooms.js",
  "game/story/music.js",
  "game/player-photos.js",
  "assets/story-music/tracks.json",
  "ui-nav.js",
  "features.js",
  "shell.js",
  "assets/keyart/ab-de-villiers.webp",
  "presentation.js",
  "manifest.webmanifest",
  "assets/world-countries-50m.json",
  "assets/vendor/d3-array.min.js",
  "assets/vendor/d3-geo.min.js",
  "assets/vendor/topojson-client.min.js",
  "assets/icon-192.png",
  "assets/photos/johannesburg.jpg",
  "assets/photos/cape-town.jpg",
  "assets/photos/durban.jpg",
  "assets/photos/harare.jpg",
  "assets/photos/bulawayo.jpg",
  "assets/photos/windhoek.jpg",
  "assets/photos/nets.jpg",
  "assets/photos/matchday-1.jpg",
  "assets/photos/matchday-2.jpg"
];

/* The nation flags: small and they never change, so they are stored on the
   device at install and served from there first (no waiting on the network). */
const FLAGS = [
  "assets/flags/AF.svg",
  "assets/flags/AU.svg",
  "assets/flags/BD.svg",
  "assets/flags/ENG.svg",
  "assets/flags/IN.svg",
  "assets/flags/LK.svg",
  "assets/flags/NZ.svg",
  "assets/flags/PK.svg",
  "assets/flags/ZA.svg",
  "assets/flags/ZW.svg",
  "assets/flags/ae.svg",
  "assets/flags/ag.svg",
  "assets/flags/bb.svg",
  "assets/flags/ca.svg",
  "assets/flags/dm.svg",
  "assets/flags/gd.svg",
  "assets/flags/gy.svg",
  "assets/flags/ie.svg",
  "assets/flags/it.svg",
  "assets/flags/je.svg",
  "assets/flags/jm.svg",
  "assets/flags/kn.svg",
  "assets/flags/kw.svg",
  "assets/flags/lc.svg",
  "assets/flags/na.svg",
  "assets/flags/nl.svg",
  "assets/flags/np.svg",
  "assets/flags/om.svg",
  "assets/flags/tt.svg",
  "assets/flags/ug.svg",
  "assets/flags/us.svg",
  "assets/flags/vc.svg"
];
const isFlag = (url) => /\/assets\/flags\/[^/]+\.svg$/.test(url.pathname);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...CORE, ...FLAGS])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== "wcc-commentary").map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!sameOrigin && !isFont) return;
  if (request.headers.has("range")) return;
  if (sameOrigin && isFlag(url)) {
    event.respondWith(caches.match(request, { ignoreSearch: true }).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); }
      return response;
    })));
    return;
  }
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && (sameOrigin || isFont)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: sameOrigin }).then((cached) => cached || caches.match("index.html")))
  );
});
