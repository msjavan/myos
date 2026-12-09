const vaultId = "dana-mobile-vault";
const legacyId = "dana-mobile-tasks";
const byId = id => document.getElementById(id);
let session;
let record;
let busy = false;
let editingId;
let detailId;
const priorities = {urgent:"فوری", high:"مهم", medium:"عادی"};
const priorityRank = {urgent:0, high:1, medium:2};
const persianDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium"});
function status(message) { byId("status").textContent = message; }
function readRecord() { return JSON.parse(localStorage.getItem(vaultId) || "null"); }
function showLock() {
  session = undefined;
  selectView("today");
  query = "next";
  byId("goals-list").replaceChildren();
  byId("answer-list").replaceChildren();
  byId("cbi-tasks").replaceChildren();
  byId("answer").textContent = "";
  byId("goal-summary").textContent = "";
  byId("editor").close();
  byId("details").close();
  byId("lock").hidden = true;
  byId("detail-title").textContent = "";
  byId("detail-due").textContent = "";
  detailId = undefined;
  byId("edit-form").reset();
  editingId = undefined;
  byId("work").hidden = true;
  byId("tasks").replaceChildren();
  byId("next").textContent = "";
  byId("capture").reset();
  byId("unlock").reset();
  record = readRecord();
  byId("lock-title").textContent = record ? "باز کردن داده‌ها" : "تنظیم گذرواژهٔ محلی";
  byId("password").minLength = record ? 1 : 12;
  byId("password").autocomplete = record ? "current-password" : "new-password";
  byId("confirm-label").hidden = Boolean(record);
  byId("confirm").required = !record;
  byId("unlock").hidden = false;
  updateBiometricControls();
}
async function write(tasks, current) {
  const sealed = {...await DanaVault.seal(tasks,current.key,current.salt), biometric: record?.biometric};
  localStorage.setItem(vaultId,JSON.stringify(sealed));
  record = sealed;
  current.tasks = tasks;
}
byId("unlock").onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  const password = byId("password").value;
  status("");
  try {
    await navigator.locks.request(vaultId, async () => {
      const stored = readRecord();
      if (stored) session = await DanaVault.open(stored,password);
      else {
        if (password.length < 12 || password !== byId("confirm").value) {
          status("گذرواژه باید دست‌کم ۱۲ نویسه باشد و تکرار آن مطابقت داشته باشد.");
          return;
        }
        const salt = DanaVault.random(16);
        const initial = {salt,key:await DanaVault.derive(password,salt)};
        await write(JSON.parse(localStorage.getItem(legacyId) || "[]"),initial);
        session = initial;
      }
      localStorage.removeItem(legacyId);
      record = readRecord();
    });
    if (!session) return;
    showWork();
  } catch {
    showLock();
    status("باز کردن داده‌ها ممکن نشد. گذرواژه و فضای ذخیرهٔ مرورگر را بررسی کنید.");
  } finally { busy = false; }
};
function updateBiometricControls() {
  const available = DanaVault.biometricAvailable();
  byId("biometric-unlock").hidden = !available || !record?.biometric;
  byId("open-mobile-settings").hidden = !session;
  byId("biometric-unavailable").hidden = available || Boolean(record?.biometric);
  byId("biometric-settings").hidden = !session || (!available && !record?.biometric);
  byId("biometric-settings").textContent = record?.biometric ? "غیرفعال کردن ورود با گوشی" : "فعال‌سازی ورود با اثر انگشت یا چهره";
}
function showWork() {
  byId("unlock").reset();
  byId("unlock").hidden = true;
  byId("work").hidden = false;
  byId("lock").hidden = false;
  updateBiometricControls();
  render();
}
byId("biometric-unlock").onclick = async () => {
  if (busy || session || !record?.biometric) return;
  busy = true;
  status("");
  try {
    const unlocked = await DanaVault.openBiometric(record);
    if (JSON.stringify(readRecord()) !== JSON.stringify(record)) throw new Error("Vault changed");
    session = unlocked;
    showWork();
  } catch {
    showLock();
    status("باز کردن قفل با گوشی انجام نشد. دوباره امتحان کنید یا گذرواژه را وارد کنید.");
  } finally { busy = false; }
};
byId("biometric-settings").onclick = async () => {
  if (busy || !session) return;
  busy = true;
  const removing = Boolean(record.biometric);
  try {
    const biometric = removing ? undefined : await DanaVault.enroll(session.key);
    await navigator.locks.request(vaultId, () => {
      if (JSON.stringify(readRecord()) !== JSON.stringify(record)) throw new Error("Vault changed");
      const updated = {...record, biometric};
      localStorage.setItem(vaultId, JSON.stringify(updated));
      record = updated;
    });
    updateBiometricControls();
    status(removing ? "ورود با گوشی غیرفعال شد." : "ورود با گوشی فعال شد.");
  } catch (error) {
    status(removing ? "غیرفعال‌سازی انجام نشد. قفل را دوباره باز کنید و تلاش کنید." :
      error.message === "PRF unavailable" ? "گوشی تأیید شد، اما مدیر گذرواژه کلید PRF لازم برای باز کردن داده‌های دانا را برنگرداند." :
      error.name === "NotAllowedError" ? "تأیید گوشی کامل نشد یا لغو شد. دوباره امتحان کنید." :
      "ثبت ورود با گوشی انجام نشد. دوباره تلاش کنید.");
  } finally { busy = false; }
};
async function save(change) {
  if (!session || busy) return false;
  busy = true;
  try {
    await navigator.locks.request(vaultId,async () => {
      if (JSON.stringify(readRecord()) !== JSON.stringify(record)) throw new Error("Vault changed");
      await write(change(session.tasks),session);
    });
    status("");
    render();
    return true;
  } catch {
    status("ذخیره انجام نشد. اگر دانا در تب دیگری باز است، دوباره قفل را باز کنید.");
    return false;
  } finally { busy = false; }
}
function compareTasks(a, b) {
  return (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)
    || (a.due || "9999").localeCompare(b.due || "9999");
}
function openEditor(task) {
  editingId = task.id;
  byId("edit-title").value = task.title;
  byId("edit-priority").value = Object.hasOwn(priorities,task.priority) ? task.priority : "medium";
  byId("edit-due").value = task.due || "";
  byId("edit-status").textContent = "";
  byId("editor").showModal();
}
function taskDue(task) {
  const date = task.due && new Date(task.due + "T12:00:00");
  return date && Number.isFinite(date.getTime()) ? persianDate.format(date) : "";
}

function showDetails(task) {
  detailId = task.id;
  byId("detail-title").textContent = task.title;
  byId("detail-priority").textContent = priorities[task.priority] || "عادی";
  byId("detail-hero").dataset.tone = task.priority || "medium";
  byId("goal-toggle").textContent = task.goal ? "برداشتن از اهداف" : "افزودن به اهداف";
  byId("detail-state").textContent = task.done ? "انجام‌شده" : "باز";
  byId("detail-due").textContent = taskDue(task) || "تعیین نشده";
  byId("detail-toggle").textContent = task.done ? "بازگشایی کار" : "ثبت به‌عنوان انجام‌شده";
  byId("detail-status").textContent = "";
  if (!byId("details").open) byId("details").showModal();
}

const navigation = [...document.querySelectorAll(".dock button, #open-mobile-settings")];
const prompts = [...document.querySelectorAll(".prompts button")];
let query = "next";

function selectView(name) {
  for (const button of navigation) {
    const active = button.dataset.view === name;
    byId(button.getAttribute("aria-controls")).hidden = !active;
    if (active) {
      button.setAttribute("aria-current", "page");
      document.title = "دانا · " + button.textContent.trim();
    } else {
      button.removeAttribute("aria-current");
    }
  }
  document.querySelector(".courtyard").hidden = name !== "today";
  window.scrollTo(0, 0);
}

for (const button of navigation) {
  button.onclick = () => selectView(button.dataset.view);
}
for (const button of prompts) {
  button.onclick = () => {
    query = button.dataset.query;
    render();
  };
}

function renderCbi(tasks, openTasks) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const overdue = task => task.due && new Date(task.due + "T00:00:00") < today;
  const urgent = task => task.priority === "urgent";
  const high = task => task.priority === "high";
  const goals = tasks.filter(task => task.goal);
  const format = new Intl.NumberFormat("fa-IR");
  byId("cbi-open").textContent = format.format(openTasks.length);
  byId("cbi-urgent").textContent = format.format(openTasks.filter(urgent).length);
  byId("cbi-high").textContent = format.format(openTasks.filter(high).length);
  byId("cbi-overdue").textContent = format.format(openTasks.filter(overdue).length);
  byId("cbi-goals").textContent = goals.length
    ? format.format(Math.round(100 * goals.filter(task => task.done).length / goals.length)) + "٪"
    : "—";
  const attention = openTasks.filter(task => urgent(task) || high(task) || overdue(task));
  byId("cbi-empty").hidden = attention.length > 0;
  byId("cbi-tasks").replaceChildren(...attention.map(taskRow));
}

function renderGoals(tasks) {
  const goals = tasks.filter(task => task.goal);
  const done = goals.filter(task => task.done).length;
  const number = new Intl.NumberFormat("fa-IR");
  byId("goal-summary").textContent = number.format(done) + " از " + number.format(goals.length) + " انجام شده";
  byId("goal-progress").max = goals.length || 1;
  byId("goal-progress").value = done;
  byId("goals-empty").hidden = goals.length > 0;
  byId("goals-list").replaceChildren(...goals.map(taskRow));
}

function renderAssistant(openTasks) {
  let matches;
  let message;
  if (query === "due") {
    matches = openTasks.filter(task => taskDue(task)).sort((a,b) => a.due.localeCompare(b.due));
    message = matches.length ? "از نزدیک‌ترین سررسید شروع کنید." : "کار بازی با سررسید ثبت‌شده ندارید.";
  } else if (query === "urgent") {
    matches = openTasks.filter(task => task.priority === "urgent");
    message = matches.length ? "این کارهای فوری هنوز باز هستند." : "کار فوریِ بازی ندارید.";
  } else {
    matches = openTasks.slice(0, 1);
    message = matches.length ? "با توجه به اولویت و سررسید، از این کار شروع کنید." : "برای شروع، یک کار در بخش «امروز» ثبت کنید.";
  }
  for (const button of prompts) {
    button.setAttribute("aria-pressed", String(button.dataset.query === query));
  }
  byId("answer").textContent = message;
  byId("answer-list").replaceChildren(...matches.map(taskRow));
}

function taskRow(task) {
  const row = document.createElement("li");
  const card = document.createElement("button");
  card.type = "button";
  card.className = "task-card";
  card.dataset.tone = task.priority || "medium";
  const label = document.createElement("span");
  label.className = "task-label";
  const title = document.createElement("strong");
  title.textContent = task.title;
  const due = document.createElement("small");
  due.textContent = taskDue(task) || (task.done ? "انجام‌شده" : "بدون سررسید");
  const priority = document.createElement("span");
  priority.className = "priority";
  priority.textContent = priorities[task.priority] || "عادی";
  const arrow = document.createElement("span");
  arrow.textContent = "‹";
  arrow.setAttribute("aria-hidden","true");
  label.append(title,due);
  card.append(label,priority,arrow);
  card.onclick = () => showDetails(task);
  row.append(card);
  return row;
}

function render() {
  const tasks = [...session.tasks].sort(compareTasks);
  const openTasks = tasks.filter(task => !task.done);
  const number = new Intl.NumberFormat("fa-IR");
  byId("urgent-count").textContent = number.format(openTasks.filter(task => task.priority === "urgent").length);
  byId("high-count").textContent = number.format(openTasks.filter(task => task.priority === "high").length);
  byId("open-count").textContent = number.format(openTasks.length);
  const next = openTasks[0];
  byId("next").disabled = !next;
  byId("next").textContent = next ? next.title : "هنوز کاری برای پیگیری ندارید.";
  byId("next").onclick = next ? () => showDetails(next) : null;

  const filter = byId("filter").value;
  const visible = tasks.filter(task => filter === "all" || Boolean(task.done) === (filter === "done"));
  byId("empty").textContent = visible.length ? "" : "در این نما کاری وجود ندارد.";
  byId("tasks").replaceChildren(...visible.map(taskRow));
  renderGoals(tasks);
  renderCbi(tasks, openTasks);
  renderAssistant(openTasks);
  if (byId("details").open) {
    const task = tasks.find(item => item.id === detailId);
    if (task) showDetails(task);
  }
}

byId("detail-toggle").onclick = async () => {
  const id = detailId;
  if (!await save(items => items.map(item => item.id === id ? {...item,done:!item.done} : item))) {
    byId("detail-status").textContent = byId("status").textContent;
  }
};
byId("goal-toggle").onclick = async () => {
  const id = detailId;
  if (!await save(items => items.map(item => item.id === id ? {...item, goal: !item.goal} : item))) {
    byId("detail-status").textContent = byId("status").textContent;
  }
};
byId("detail-edit").onclick = () => {
  const task = session?.tasks.find(item => item.id === detailId);
  if (task) openEditor(task);
};
byId("filter").onchange = render;
byId("edit-cancel").onclick = () => byId("editor").close();
byId("editor").addEventListener("close", () => {
  byId("edit-form").reset();
  byId("edit-status").textContent = "";
  editingId = undefined;
});
byId("edit-form").onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const id = editingId;
  const title = byId("edit-title").value.trim();
  if (!title) { byId("edit-status").textContent = "عنوان کار را وارد کنید."; return; }
  const priority = byId("edit-priority").value;
  const due = byId("edit-due").value;
  if (await save(items => items.map(item => item.id === id ? {...item,title,priority,due} : item))) byId("editor").close();
  else byId("edit-status").textContent = byId("status").textContent;
};
byId("capture").onsubmit = async event => {
  event.preventDefault();
  const input = byId("title");
  const title = input.value.trim();
  if (title && await save(items => [...items,{id:crypto.randomUUID(),title,done:false}]) && input.value.trim() === title) input.value = "";
};
byId("lock").onclick = () => { if (!busy) { showLock(); status(""); byId("password").focus(); } };
byId("date").textContent = new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"full"}).format();
showLock();
const updateCheck = byId("check-update");
const updateApply = byId("apply-update");
const updateMessage = message => { byId("update-status").textContent = message; };
let updating = false;
let applyingUpdate = false;

if ("serviceWorker" in navigator) {
  const workers = navigator.serviceWorker;
  const registration = workers.register("./sw.js", {updateViaCache:"none"});
  function showWaiting(reg) {
    updateApply.hidden = !reg.waiting;
    if (reg.waiting) updateMessage("نسخهٔ جدید آماده است.");
    return Boolean(reg.waiting);
  }
  registration.then(reg => {
    updateCheck.disabled = false;
    showWaiting(reg);
    function watch(worker) {
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") showWaiting(reg);
        if (worker.state === "redundant" && !reg.waiting && !reg.installing)
          updateMessage("آماده‌سازی نسخهٔ جدید انجام نشد.");
      });
    }
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg.installing));

    async function checkUpdate(manual = false) {
      if (updating || applyingUpdate || showWaiting(reg)) return;
      updating = true;
      updateCheck.disabled = true;
      if (manual) updateMessage("در حال بررسی نسخه…");
      try {
        await reg.update();
        if (!showWaiting(reg) && manual) {
          updateMessage(reg.installing ? "در حال دریافت فایل‌های نسخهٔ جدید…" : "نسخهٔ فعلی به‌روز است.");
        }
      } catch {
        if (manual) updateMessage("بررسی نسخه انجام نشد. اتصال اینترنت را بررسی کنید.");
      } finally {
        updating = false;
        updateCheck.disabled = false;
      }
    }
    updateCheck.onclick = () => checkUpdate(true);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkUpdate();
    });
    checkUpdate();

    updateApply.onclick = () => {
      if (!reg.waiting || applyingUpdate || busy) return;
      applyingUpdate = true;
      updateApply.disabled = true;
      updateMessage("در حال اعمال نسخهٔ جدید…");
      reg.waiting.postMessage({type:"APPLY_UPDATE"});
      setTimeout(() => {
        applyingUpdate = false;
        updateApply.disabled = false;
        if (!showWaiting(reg)) updateMessage("نسخهٔ جدید با باز کردن دوبارهٔ دانا بارگذاری می‌شود.");
      }, 10000);
    };
    workers.addEventListener("controllerchange", () => {
      if (applyingUpdate) location.reload();
    });
  }).catch(() => updateMessage("سرویس به‌روزرسانی در دسترس نیست."));
} else {
  updateMessage("این مرورگر از به‌روزرسانی برنامه پشتیبانی نمی‌کند.");
}
