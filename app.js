const vaultId = "dana-mobile-vault";
const legacyId = "dana-mobile-tasks";
const byId = id => document.getElementById(id);
let session;
let record;
let busy = false;
let editingId;
const priorities = {urgent:"فوری", high:"مهم", medium:"عادی"};
const priorityRank = {urgent:0, high:1, medium:2};
const persianDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium"});
function status(message) { byId("status").textContent = message; }
function readRecord() { return JSON.parse(localStorage.getItem(vaultId) || "null"); }
function showLock() {
  session = undefined;
  byId("editor").close();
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
}
async function write(tasks, current) {
  const sealed = await DanaVault.seal(tasks,current.key,current.salt);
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
    byId("unlock").reset();
    byId("unlock").hidden = true;
    byId("work").hidden = false;
    render();
  } catch {
    showLock();
    status("باز کردن داده‌ها ممکن نشد. گذرواژه و فضای ذخیرهٔ مرورگر را بررسی کنید.");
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
function render() {
  const tasks = [...session.tasks].sort(compareTasks);
  const filter = byId("filter").value;
  const visible = tasks.filter(task => filter === "all" || Boolean(task.done) === (filter === "done"));
  byId("next").textContent = tasks.find(task => !task.done)?.title || "هنوز کاری برای پیگیری ندارید.";
  byId("empty").textContent = visible.length ? "" : "در این نما کاری وجود ندارد.";
  byId("tasks").replaceChildren(...visible.map(task => {
    const row = document.createElement("li");
    const label = document.createElement("div");
    label.className = "task-label";
    const title = document.createElement("strong");
    title.textContent = task.title;
    const details = document.createElement("small");
    const due = task.due && new Date(task.due + "T12:00:00");
    details.textContent = [priorities[task.priority] || "عادی",
      due && Number.isFinite(due.getTime()) ? persianDate.format(due) : ""].filter(Boolean).join(" · ");
    label.append(title,details);
    const action = document.createElement("button");
    action.type = "button";
    action.textContent = task.done ? "بازگشایی" : "انجام شد";
    action.setAttribute("aria-label",action.textContent + " — " + task.title);
    action.onclick = () => save(items => items.map(item => item.id === task.id ? {...item,done:!item.done} : item));
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "ویرایش";
    edit.setAttribute("aria-label","ویرایش — " + task.title);
    edit.onclick = () => openEditor(task);
    row.append(label,edit,action);
    return row;
  }));
}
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
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => status("آماده‌سازی استفادهٔ آفلاین انجام نشد."));
