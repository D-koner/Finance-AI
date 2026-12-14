window.onhashchange = null;   // all sections are on one page

// Highlight the section on screen
const spy = new IntersectionObserver(entries => entries.forEach(entry => {
  if (!entry.isIntersecting) return;
  const id = entry.target.id;
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("active", a.hash === "#" + id));
  if (id === "retire" && canRetire() && !data.retireAdvice) askAI("retireAdvice");
  if (id === "goals" && data.factors && data.goal && !data.goalAdvice) askAI("goalAdvice");
}), { rootMargin: "-45% 0px -50% 0px" });
document.querySelectorAll("main section").forEach(s => spy.observe(s));

// Account menu
let userName = null;
let mode = "login";

function setUser(name) {
  userName = name;
  const show = (act, visible) => document.querySelector(`[data-act="${act}"]`).hidden = !visible;
  show("login", !name);
  show("signup", !name);
  show("logout", !!name);
}

function openAuth(kind) {
  mode = kind;
  $("authTitle").textContent = kind === "login" ? "Sign In" : "Sign Up";
  $("authForm").elements.name.hidden = kind === "login";
  $("authError").textContent = "";
  $("authBox").showModal();
}

async function openProfile() {
  if (!userName) return openAuth("login");
  const out = await (await fetch("/api/history")).json();
  $("profileName").textContent = `${userName}'s risk history`;
  $("historyList").textContent = out.error || (out.items.length ? "" : "No history yet.");
  (out.items || []).forEach(item => {
    const p = document.createElement("p");
    p.textContent = `${item.date}: ${item.risk} risk. Income ₹${item.inputs.Income}, ` +
      `loan ₹${item.inputs["Loan Amount"]}, credit score ${item.inputs["Credit Score"]}`;
    $("historyList").append(p);
  });
  $("profileBox").showModal();
}

$("userBtn").onclick = () => $("menu").hidden = !$("menu").hidden;

$("menu").onclick = async e => {
  const act = e.target.dataset.act;
  if (!act) return;
  $("menu").hidden = true;
  if (act === "profile") return openProfile();
  if (act === "login" || act === "signup") return openAuth(act);
  await post("/api/logout", {});
  sessionStorage.removeItem("finance");
  location.reload();
};

$("authForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const out = await post("/api/" + mode, values(e.target));
    if (out.error) return $("authError").textContent = out.error;
    setUser(out.name);
    e.target.reset();
    $("authBox").close();
  } catch (err) {
    $("authError").textContent = err.message;
  }
};

document.querySelectorAll(".close").forEach(b => b.onclick = () => b.closest("dialog").close());

$("feedbackForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const out = await post("/api/feedback", values(e.target));
    $("feedbackNote").textContent = out.error || "Thank you for your feedback!";
    if (!out.error) e.target.reset();
  } catch (err) {
    $("feedbackNote").textContent = err.message;
  }
};

fetch("/api/me").then(r => r.json()).then(u => setUser(u.name));