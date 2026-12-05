// Plays the shots of demo/script.md against the demo server; recorded by the app-demo skill's record.mjs.
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const CAST = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "cast.json"), "utf8"));
const QUESTION = CAST.searches[0].question;
const PERSON = CAST.people.find((p) => p.name === "Lotte Verhaeghe");
const LEUVEN = CAST.people.find((p) => p.city === "Leuven");
const NEARBY = CAST.people.find((p) => p.name === "Elien Goossens");
const FLY = ["flyTo", {center: [4.15, 51.0], zoom: 8.3, duration: 3200, curve: 1.6}];
const FIT = ["fitBounds", {bounds: [[-124, 26], [9, 54]], padding: 60, duration: 1800}];

export default async (demo) => {
  const {page, pause, glide, glideTo, click, clickAt, scrollTo, camera, speed, slowed, centerOf, settled, map} = demo;
  const at = (p) => [p.lon, p.lat];

  // Clicks the cluster that holds the person up to twice, zooms in on them if they are still grouped,
  // hovers their dot so its label shows, then opens their card.
  async function openOnMap(person) {
    for (let i = 0; i < 2; i++) {
      const cluster = await map.clusterOf("people", at(person));
      if (!cluster) break;
      await slowed(async () => {
        await clickAt(cluster, 0.5);
        await pause(0.3);
        await map.idle();
      });
      await pause(0.35);
    }
    if (await map.clusterOf("people", at(person))) {
      await glideTo(await map.point(at(person)));
      await pause(0.2);
      await map.move("easeTo", {around: at(person), zoom: 12.6, duration: 1300});
      await map.idle();
    }
    // The map only sees a hover when the pointer moves onto the dot, so it comes in from the side.
    const dot = await map.point(at(person));
    const {x, y} = demo.pointer;
    if (Math.hypot(x - dot.x, y - dot.y) < 40) await glideTo({x: dot.x - 90, y: dot.y + 60});
    await glideTo(dot);
    await pause(1.1);
    await clickAt(await map.point(at(person)));
    await pause(1.6);
    await page.keyboard.press("Escape");
  }

  // Warm-up: play the map part twice with someone already in the network nearby, so every tile is cached before recording.
  for (let pass = 0; pass < 2; pass++) {
    await page.goto(demo.base + "/people");
    await map.idle();
    await openOnMap(NEARBY);
    await map.move(...FLY);
    await map.idle();
    await openOnMap(LEUVEN);
    await map.move(...FIT);
    await map.idle();
  }

  await page.goto(demo.base + "/");
  await settled();
  await map.idle();
  await demo.start();

  demo.shot("S1");
  await pause(1.1);

  demo.shot("S2");
  camera(0, 0, 960, 0.9);
  await click(page.locator("textarea[name=question]"));
  await demo.type(QUESTION);
  await pause(0.35);
  await click(page.getByRole("button", {name: "Search", exact: true}));

  demo.shot("S3");
  await page.waitForURL(/\/searches\/[^/]+$/);
  await pause(0.5);
  speed(4);
  // The count line with its Export link replaces the status line once the search is done.
  await page.waitForSelector("[role=status] a[href$='export.csv']", {timeout: 120_000});
  await map.idle();
  speed(1);
  camera(0, 0, 1440, 0.9);
  await pause(0.8);

  demo.shot("S4");
  const sections = page.locator(".lionet-results__list h2");
  await glide(260, 420);
  await pause(0.5);
  await scrollTo(sections.nth(1), 16);
  await pause(0.6);
  const person = page.getByRole("link", {name: PERSON.name, exact: true}).first();
  await scrollTo(person, 160);
  await pause(0.3);

  demo.shot("S5");
  await click(person);
  await page.waitForURL(/\/people\//);
  await settled();
  camera(0, 40, 980, 0.9);
  await pause(1.1);
  const source = page.locator("main a[href^='/sources/']:visible").first();
  if (await source.count()) {
    await glideTo(await centerOf(source));
    await pause(0.9);
  }
  await click(page.getByRole("button", {name: "Add", exact: true}).first());
  await settled();
  await pause(1.2);

  demo.shot("S6");
  camera(0, 0, 1440, 0.8);
  await click(page.locator("header").getByRole("link", {name: "Network", exact: true}));
  await page.waitForURL(/\/people/);
  await settled();
  await map.idle();
  await pause(0.7);

  demo.shot("S7");
  await openOnMap(PERSON);

  demo.shot("S8");
  await map.move(...FLY);
  await map.idle();
  await openOnMap(LEUVEN);

  demo.shot("S9");
  await map.move(...FIT);
  await map.idle();
  await pause(0.4);
  const rows = page.locator(".lionet-results__list h3");
  await glide(250, 520);
  await scrollTo(rows.nth(9), 16, 1.6);
  await pause(0.4);
  await scrollTo(rows.nth(19), 16, 1.6);
  await pause(0.6);
  await scrollTo(rows.first(), 120, 1.1);
  await pause(1.6);
};
