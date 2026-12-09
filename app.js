const key = "dana-mobile-tasks";
const byId = id => document.getElementById(id);
let tasks = [];
try { tasks = JSON.parse(localStorage.getItem(key) || "[]"); } catch { byId("status").textContent = "خواندن کارهای ذخیره‌شده ممکن نشد."; }
function save(updated) {
  try {
    localStorage.setItem(key, JSON.stringify(updated));
    tasks = updated;
    byId("status").textContent = "";
    render();
    return true;
  } catch {
    byId("status").textContent = "ذخیره انجام نشد. فضای مرورگر را بررسی کنید.";
    return false;
  }
}
function render() {
  byId("next").textContent = tasks.find(task => !task.done)?.title || "هنوز کاری برای پیگیری ندارید.";
  const rows = tasks.map(task => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = task.title;
    const action = document.createElement("button");
    action.type = "button";
    action.textContent = task.done ? "بازگشایی" : "انجام شد";
    action.setAttribute("aria-label", action.textContent + " — " + task.title);
    action.onclick = () => save(tasks.map(item => item.id === task.id ? {...item, done: !item.done} : item));
    row.append(label, action);
    return row;
  });
  byId("tasks").replaceChildren(...rows);
}
byId("date").textContent = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {dateStyle:"full"}).format();
byId("capture").onsubmit = event => {
  event.preventDefault();
  const input = byId("title");
  const title = input.value.trim();
  if (title && save([...tasks, {id:crypto.randomUUID(), title, done:false}])) input.value = "";
};
render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {
  byId("status").textContent = "آماده‌سازی استفادهٔ آفلاین انجام نشد.";
});
