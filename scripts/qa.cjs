// Live checks of the database rules and Realtime: `npm run qa` (reads .env.local).
// It adds two people named "QA Bot ..." to the project, so they show on the map for a few seconds,
// and removes every row it made at the end.
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("crypto");
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!URL || !KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local first (see .env.example).");
  process.exit(1);
}
const results = [];
const made = []; // {id, key} for clean-up
function ok(name, pass, detail) {
  results.push({ name, pass: !!pass });
  console.log((pass ? "PASS  " : "FAIL  ") + name + (detail && !pass ? "  :: " + detail : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newKey = () => randomUUID() + randomUUID();

function listen(client, log) {
  return new Promise((resolve, reject) => {
    const ch = client
      .channel("room")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "people" }, (p) => log.push({ t: "insert", id: p.new.id }))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "people" }, (p) => log.push({ t: "delete", id: p.old && p.old.id }))
      .on("broadcast", { event: "emoji" }, ({ payload }) => log.push({ t: "emoji", ...payload }))
      .on("broadcast", { event: "wave" }, ({ payload }) => log.push({ t: "wave", ...payload }))
      .on("broadcast", { event: "match" }, ({ payload }) => log.push({ t: "match", ...payload }))
      .subscribe((st) => {
        if (st === "SUBSCRIBED") resolve(ch);
        if (st === "CHANNEL_ERROR" || st === "TIMED_OUT") reject(new Error("realtime " + st));
      });
  });
}

async function add(client, name, tags, findMe) {
  const key = newKey();
  const { data, error } = await client.rpc("add_person", { p_name: name, p_tags: tags, p_find_me: findMe, p_key: key });
  if (data && data.id) made.push({ id: data.id, key });
  return { data, error, key };
}

async function main() {
  const a = createClient(URL, KEY);
  const b = createClient(URL, KEY);
  const logA = [];
  const logB = [];
  const chA = await listen(a, logA);
  const chB = await listen(b, logB);
  ok("Realtime: two visitors connected", true);
  await sleep(1500);

  const A = await add(a, "QA Bot A", ["qa", "ai"], "QA corner");
  ok("Add person with tags and where-to-find-you", A.data && A.data.id && A.data.find_me === "QA corner", A.error && A.error.message);
  const B = await add(b, "QA Bot B", ["qa", "design"], "   ");
  ok("Blank where-to-find-you is saved as empty", B.data && B.data.id && B.data.find_me === null, B.error ? B.error.message : JSON.stringify(B.data));
  await sleep(2500);
  ok(
    "Realtime: a new person appears live for others",
    logB.some((e) => e.t === "insert" && e.id === A.data.id) && logA.some((e) => e.t === "insert" && e.id === B.data.id)
  );

  let r = await a.from("people").select("id").in("id", [A.data.id, B.data.id]);
  ok("Everyone can read the room", !r.error && r.data.length === 2, r.error && r.error.message);
  r = await a.from("person_keys").select("*").limit(5);
  ok("Secret keys are hidden from the public", r.error || r.data.length === 0, "got " + JSON.stringify(r.data));
  r = await a.from("likes").select("*").limit(5);
  ok("Who-liked-whom is hidden from the public", r.error || r.data.length === 0, "got " + JSON.stringify(r.data));

  await a.from("people").delete().eq("id", B.data.id);
  r = await a.from("people").select("id").eq("id", B.data.id);
  ok("Nobody can delete someone else directly", r.data && r.data.length === 1);
  await a.from("people").update({ name: "hacked" }).eq("id", B.data.id);
  r = await a.from("people").select("name").eq("id", B.data.id).single();
  ok("Nobody can rename someone else", r.data && r.data.name === "QA Bot B", r.data && r.data.name);

  const bad = [
    ["Empty name is rejected", "", ["qa"], ""],
    ["Name over 40 characters is rejected", "Q".repeat(41), ["qa"], ""],
    ["No tags is rejected", "QA bad", [], ""],
    ["Four tags is rejected", "QA bad", ["qa", "b", "c", "d"], ""],
    ["A 300-character tag is rejected", "QA bad", ["x".repeat(300)], ""],
    ["Where-to-find-you over 60 characters is rejected", "QA bad", ["qa"], "y".repeat(61)],
  ];
  for (const [label, n, t, f] of bad) {
    const x = await add(a, n, t, f);
    ok(label, !!x.error, "was accepted");
  }
  const weak = await a.rpc("add_person", { p_name: "QA bad", p_tags: ["qa"], p_find_me: "", p_key: "short" });
  ok("A weak key is rejected", !!weak.error, "was accepted");
  if (weak.data && weak.data.id) made.push({ id: weak.data.id, key: "short" });

  await chA.send({ type: "broadcast", event: "emoji", payload: { e: "🔥" } });
  await chA.send({ type: "broadcast", event: "wave", payload: { to: B.data.id, from: A.data.id } });
  await sleep(1500);
  ok("Emoji reaction reaches everyone", logB.some((e) => e.t === "emoji" && e.e === "🔥"));
  ok("Wave reaches the other person", logB.some((e) => e.t === "wave" && e.to === B.data.id && e.from === A.data.id));

  r = await a.rpc("like_person", { p_from: A.data.id, p_key: B.key, p_to: B.data.id });
  ok("Nobody can swipe as someone else", !!r.error, "was accepted");
  r = await a.rpc("like_person", { p_from: A.data.id, p_key: A.key, p_to: B.data.id });
  ok("First swipe right is not a match yet", !r.error && r.data === false, r.error ? r.error.message : String(r.data));
  r = await a.rpc("my_matches", { p_id: A.data.id, p_key: A.key });
  ok("No match listed before they swipe back", !r.error && r.data.length === 0);
  r = await b.rpc("like_person", { p_from: B.data.id, p_key: B.key, p_to: A.data.id });
  ok("Swiping back makes a match", !r.error && r.data === true, r.error ? r.error.message : String(r.data));
  r = await a.rpc("like_person", { p_from: A.data.id, p_key: A.key, p_to: B.data.id });
  ok("Swiping right twice does no harm", !r.error && r.data === true, r.error && r.error.message);
  r = await a.rpc("like_person", { p_from: A.data.id, p_key: A.key, p_to: A.data.id });
  ok("Swiping on yourself is never a match", !r.error && r.data === false);
  const mA = await a.rpc("my_matches", { p_id: A.data.id, p_key: A.key });
  const mB = await b.rpc("my_matches", { p_id: B.data.id, p_key: B.key });
  ok(
    "Both people see the match",
    mA.data && mA.data.some((p) => p.id === B.data.id) && mB.data && mB.data.some((p) => p.id === A.data.id)
  );
  r = await a.rpc("my_matches", { p_id: A.data.id, p_key: newKey() });
  ok("Matches stay private without the key", !r.error && r.data.length === 0);
  await chB.send({ type: "broadcast", event: "match", payload: { a: B.data.id, b: A.data.id } });
  await sleep(1500);
  ok("Match alert reaches the other person live", logA.some((e) => e.t === "match" && e.b === A.data.id));

  r = await b.rpc("delete_person", { p_id: A.data.id, p_key: B.key });
  ok("Nobody can remove someone else", !r.error && r.data === false, r.error ? r.error.message : String(r.data));
  r = await a.rpc("delete_person", { p_id: A.data.id, p_key: A.key });
  ok("Remove me works with your own key", !r.error && r.data === true, r.error ? r.error.message : String(r.data));
  await sleep(2500);
  ok("Realtime: a removed person disappears live for others", logB.some((e) => e.t === "delete" && e.id === A.data.id));
  r = await b.rpc("my_matches", { p_id: B.data.id, p_key: B.key });
  ok("Their matches disappear with them", !r.error && r.data.length === 0);
}

main()
  .catch((e) => ok("Test script ran to the end", false, e.message))
  .finally(async () => {
    const c = createClient(URL, KEY);
    for (const m of made) await c.rpc("delete_person", { p_id: m.id, p_key: m.key });
    const left = await c.from("people").select("id,name").like("name", "QA %");
    ok("Clean-up: no test people left", left.data && left.data.length === 0, JSON.stringify(left.data));
    const pass = results.filter((x) => x.pass).length;
    console.log("\n" + pass + "/" + results.length + " passed");
    process.exit(pass === results.length ? 0 : 1);
  });
setTimeout(() => {
  console.log("TIMEOUT after 60s");
  process.exit(1);
}, 60000);
