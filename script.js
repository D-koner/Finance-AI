const $ = id => document.getElementById(id);
const RETURNS = { Low: 0.06, Medium: 0.05, High: 0.04 };  // assumed, after inflation
const money = n => "₹" + Math.round(n).toLocaleString("en-IN");

// sessionStorage belongs to one tab, so a newly opened tab starts empty
localStorage.removeItem("finance");
let data = JSON.parse(sessionStorage.getItem("finance") || "{}");
const save = () => sessionStorage.setItem("finance", JSON.stringify(data));

const values = form => Object.fromEntries(new FormData(form));
const fill = (form, obj = {}) => Object.entries(obj).forEach(([k, v]) => {
  if (form.elements[k]) form.elements[k].value = v;
});
const chatLog = [];
const pending = new Set();

// AI boxes for the retirement and goal pages
["retire", "goal"].forEach(name => $(name + "Result").insertAdjacentHTML("afterend",
  `<div id="${name}Advice" class="card" style="white-space:pre-wrap;line-height:1.6" hidden></div>`));

async function post(url, body) {
  const res = await fetch(url, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Server error ${res.status} at ${url}`);
  }
}

const context = () => ({
  profile: data.profile, risk: data.risk, riskPoints: data.factors,
  targetAge: data.target, goal: data.goal,
  retirementResult: $("retireResult").textContent,
  goalResult: $("goalResult").textContent
});

// ---------- AI advice ----------
const QUESTIONS = {
  advice: "Analyze my risk result. For each factor that added risk points, explain: " +
    "1) where the fault is, using my number, 2) why it matters, 3) how to recover, " +
    "4) numbered steps with a timeline. Order the faults from most to least serious.",
  retireAdvice: "Give me a step-by-step early retirement plan using my retirement result. " +
    "Cover any shortfall, spending changes, debt, emergency fund, monthly saving amount, " +
    "what types of accounts or investments to use, and yearly checkpoints.",
  goalAdvice: "Give me a step-by-step plan to reach my goal using my goal result. " +
    "Say how much to save monthly, where to keep the money for this time period and why, " +
    "what to cut if I am short, and milestones to track."
};

function drawAI() {
  ["advice", "retireAdvice", "goalAdvice"].forEach(key => {
        const text = pending.has(key) ? "Preparing your step-by-step advice..." : data[key];
    $(key).textContent = text || "";
    if (key !== "advice") $(key).hidden = !text;
  });
}

async function askAI(key) {
  if (pending.has(key)) return;
  pending.add(key);
  drawAI();
  try {
    const out = await post("/api/advisor",
      { history: [{ role: "user", content: QUESTIONS[key] }], context: context() });
    data[key] = out.reply;
    chatLog.push({ role: "user", content: QUESTIONS[key] }, { role: "assistant", content: out.reply });
  } catch (err) {
    data[key] = "Could not get advice: " + err.message;
  }
  pending.delete(key);
  save();
  drawAI();
}

const canRetire = () => data.factors && +data.target > +data.profile.age;

// ---------- Page navigation ----------
function showPage() {
  let page = location.hash.slice(1);
  if (!$(page)) page = "home";
  document.querySelectorAll("main section").forEach(s => s.classList.toggle("active", s.id === page));
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("active", a.hash === "#" + page));
  window.scrollTo(0, 0);
  refresh();
  if (page === "retire" && canRetire() && !data.retireAdvice) askAI("retireAdvice");
  if (page === "goals" && data.factors && data.goal && !data.goalAdvice) askAI("goalAdvice");
}

function refresh() {
  $("visuals").hidden = !data.factors;
  $("riskResult").textContent = data.factors ? `Your risk level: ${data.risk}` : "";
  if (data.factors) {
    drawVisuals();
    retirement();
    goal();
  } else {
    $("retireResult").textContent = $("goalResult").textContent =
      "Please complete the Risk Calculator first.";
  }
  drawAI();
}

// ---------- Risk matrix and graphs ----------
const bar = (label, value, max, text) =>
  `<div class="bar"><span>${label}</span><div><i style="width:${Math.max(value, 0) / max * 100}%"></i></div><span>${text}</span></div>`;

function drawVisuals() {
  const band = n => n <= 2 ? 0 : n <= 5 ? 1 : 2;
  const names = ["Low", "Medium", "High"];
  let html = `<span></span><b class="axis">Debt and job risk</b>`;
  for (let h = 2; h >= 0; h--) {
    html += `<span class="side">${names[h]} history risk</span>`;
    for (let d = 0; d < 3; d++) {
      const you = h === band(data.history) && d === band(data.debt);
      const colour = h + d < 2 ? "g" : h + d === 2 ? "a" : "r";
      html += `<div class="${colour}${you ? " you" : ""}">${you ? "You are here" : ""}</div>`;
    }
  }
  html += "<span></span>" + names.map(n => `<span>${n}</span>`).join("");
  $("matrix").innerHTML = html +
    `<p class="note">History points: ${data.history}. Debt and job points: ${data.debt}. ` +
    `Overall rating: <b>${data.risk}</b>.</p>`;
  $("probChart").innerHTML = names
    .map(n => bar(n, data.probs[n] || 0, 100, (data.probs[n] || 0) + "%")).join("");
  $("factorChart").innerHTML = Object.entries(data.factors)
    .map(([name, points]) => bar(name, points, 3, points)).join("");
}

// ---------- Early retirement ----------
function retirement() {
  if (!data.target) return $("retireResult").textContent = "Enter your target retirement age.";
  const p = data.profile, age = +p.age, months = (data.target - age) * 12;
  if (months <= 0) return $("retireResult").textContent = "Target age must be above your current age.";
  const r = RETURNS[data.risk] / 12;
  const fund = p.expenses * 12 / 0.035;               // 3.5% withdrawal rule
  const surplus = p.Income / 12 - p.expenses;
  const growth = (1 + r) ** months;
  const needed = Math.max(0, (fund - p.savings * growth) * r / (growth - 1));
  let balance = +p.savings, m = 0;
  while (balance < fund && m < 960) { balance = balance * (1 + r) + Math.max(surplus, 0); m++; }
  $("retireResult").textContent =
    `Retirement fund needed: ${money(fund)}
     Save each month to retire at ${data.target}: ${money(needed)}
     Your monthly surplus (before tax): ${money(surplus)}
     ${m < 960 ? "At this pace you can retire at about age " + Math.ceil(age + m / 12)
               : "At this pace the fund is not reachable. Raise savings or cut expenses."}`;
}

// ---------- Goal planner ----------
function goal() {
  const g = data.goal;
  if (!g) return $("goalResult").textContent = "Enter a goal to see your plan.";
  const r = RETURNS[data.risk] / 12, growth = (1 + r) ** (g.years * 12);
  const needed = Math.max(0, (g.cost - g.saved * growth) * r / (growth - 1));
  const surplus = data.profile.Income / 12 - data.profile.expenses;
  $("goalResult").textContent =
    `${g.name}: save ${money(needed)} per month for ${g.years} years.
     ${needed <= surplus ? "This fits within your monthly surplus."
                         : "This is more than your surplus. Extend the time or lower the cost."}`;
}

// ---------- Forms ----------
$("riskForm").onsubmit = async e => {
  e.preventDefault();
  const profile = values(e.target);
  $("riskResult").textContent = "Analyzing...";
  try {
    const out = await post("/api/predict", profile);
    if (out.error) return $("riskResult").textContent = out.error;
    Object.assign(data, out, { profile, advice: "", retireAdvice: "", goalAdvice: "" });
    save();
    refresh();
    $("riskResult").scrollIntoView({ behavior: "smooth" });
    askAI("advice");
  } catch (err) {
    console.error(err);
    $("riskResult").textContent = "Analysis failed: " + err.message;
  }
};

$("retireForm").onsubmit = e => {
  e.preventDefault();
  data.target = values(e.target).target;
  data.retireAdvice = "";
  save();
  refresh();
  if (canRetire()) askAI("retireAdvice");
};

$("goalForm").onsubmit = e => {
  e.preventDefault();
  data.goal = values(e.target);
  data.goalAdvice = "";
  save();
  refresh();
  if (data.factors) askAI("goalAdvice");
};

$("clear").onclick = () => {
  sessionStorage.removeItem("finance");
  location.reload();
};

// ---------- Chat ----------
function addMessage(cls, text) {
  const p = document.createElement("p");
  p.className = cls;
  p.textContent = text;
  $("messages").append(p);
  p.scrollIntoView({ block: "nearest" });
  return p;
}

$("chatToggle").onclick = () => $("chat").hidden = !$("chat").hidden;

$("chatForm").onsubmit = async e => {
  e.preventDefault();
  const question = $("question").value;
  $("question").value = "";
  addMessage("user", question);
  chatLog.push({ role: "user", content: question });
  const wait = addMessage("bot", "Thinking...");
  try {
    const out = await post("/api/advisor", { history: chatLog, context: context() });
    wait.textContent = out.reply;
    chatLog.push({ role: "assistant", content: out.reply });
  } catch (err) {
    wait.textContent = "Could not get a reply: " + err.message;
  }
};

// ---------- Start ----------
document.querySelectorAll("form").forEach(f => { f.autocomplete = "off"; });
fill($("riskForm"), data.profile);
fill($("retireForm"), { target: data.target });
fill($("goalForm"), data.goal);
window.onhashchange = showPage;
showPage();