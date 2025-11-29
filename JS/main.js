// -----------------------------
// main.js — Persistent ToDo with list, modify, delete
// -----------------------------

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, "0");

// Elements
const titleInput = $("titleInput");
const daySelect = $("dayInput");
const monthSelect = $("monthInput");
const yearSelect = $("yearInput");
const hoursInput = $("hoursInput");
const minsInput = $("minsInput");
const addBtn = $("addTaskBtn");

// Task list containers (we have separate lists for pending/completed)
const pendingListContainer = $("pendingList");
const endedListContainer = $("endedList");
const previewContainer = $("taskPreview");
const toastContainer = $("toastContainer");
const taskSearch = $("taskSearch");
const clearEndedBtn = $("clearEndedBtn");
const editModal = $("editModal");
const closeModalBtn = $("closeModal");
const saveModalBtn = $("saveModal");
const cancelModalBtn = $("cancelModal");
const modalTitle = $("modalTitle");
const modalHours = $("modalHours");
const modalMins = $("modalMins");
const modalDay = $("modalDay");
const modalMonth = $("modalMonth");
const modalYear = $("modalYear");

// -----------------------------
// Notifications + Service Worker
// -----------------------------
if ("Notification" in window) Notification.requestPermission();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}

function showNotification(title, body = "") {
  navigator.serviceWorker.getRegistration().then((reg) => {
    if (reg) {
      reg.showNotification(title, {
        body,
        icon: "/manifest_and_icons/icon512_rounded.png",
        vibrate: [200, 100, 200],
      });
    }
  });
}

// -----------------------------
// Persistent tasks
// -----------------------------
let tasks = JSON.parse(localStorage.getItem("tasks") || "[]");
// Migrate tasks to ensure `autoDone` property exists for older data
tasks = tasks.map((t) => ({ ...t, autoDone: !!t.autoDone }));

function saveTasks() {
  localStorage.setItem("tasks", JSON.stringify(tasks));
  renderTasks();
}

// -----------------------------
// Check for due tasks
// -----------------------------
setInterval(() => {
  const now = Date.now();
  tasks.forEach((task) => {
    if (!task.done && task.timestamp <= now) {
      showNotification("Task Reminder", `Time for: ${task.title}`);
      task.done = true;
      // Mark as auto-ended so UI can treat it differently
      task.autoDone = true;
      saveTasks();
      showToast(`Auto-ended: ${task.title}`, {
        type: "warning",
        duration: 7000,
      });
    }
  });
}, 30000);

// -----------------------------
// Populate Selects
// -----------------------------
function populateDays() {
  daySelect.innerHTML = `<option value="">Day</option>`;
  for (let d = 1; d <= 31; d++) {
    daySelect.innerHTML += `<option value="${pad2(d)}">${d}</option>`;
  }
}

function populateMonths() {
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  monthSelect.innerHTML = `<option value="">Month</option>`;
  monthNames.forEach((m, i) => {
    monthSelect.innerHTML += `<option value="${i}">${m}</option>`;
  });
}

function populateYears() {
  const nowYear = new Date().getFullYear();
  yearSelect.innerHTML = `<option value="">Year</option>`;
  for (let y = nowYear; y <= nowYear + 10; y++) {
    yearSelect.innerHTML += `<option value="${y}">${y}</option>`;
  }
}

// Initialize
populateDays();
populateMonths();
populateYears();
// populate modal selects too
function populateModalSelects() {
  modalDay.innerHTML = daySelect.innerHTML;
  modalMonth.innerHTML = monthSelect.innerHTML;
  modalYear.innerHTML = yearSelect.innerHTML;
}
populateModalSelects();

// If user changes the main selects after page init, we should keep modal selects updated too
[daySelect, monthSelect, yearSelect].forEach((el) => {
  el.onchange = () => populateModalSelects();
});

let taskFilter = "";

// -----------------------------
// Get timestamp
// -----------------------------
function getSelectedTimestamp() {
  const y = parseInt(yearSelect.value);
  const m = parseInt(monthSelect.value);
  const d = parseInt(daySelect.value);
  const h = parseInt(hoursInput.value);
  const mn = parseInt(minsInput.value);

  if ([y, m, d, h, mn].some((v) => isNaN(v))) return NaN;
  return new Date(y, m, d, h, mn, 0).getTime();
}

// -----------------------------
// Render tasks
// -----------------------------

// Toast / Undo helpers
let pendingUndos = []; // {task, timerId}
function showToast(message, options = {}) {
  const { type = "success", duration = 6000, undoText } = options;
  const toast = document.createElement("div");
  toast.className = `toast toast--${type}`;
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  const msg = document.createElement("div");
  msg.textContent = message;
  toast.appendChild(msg);
  const actions = document.createElement("div");
  actions.className = "toast-actions";
  if (undoText && typeof options.onUndo === "function") {
    const btn = document.createElement("button");
    btn.setAttribute("type", "button");
    btn.className = "btn";
    btn.textContent = undoText;
    btn.onclick = async () => {
      options.onUndo();
      clearTimeout(timer);
      toast.classList.add("fading");
      setTimeout(() => toast.remove(), 160);
    };
    actions.appendChild(btn);
  }
  const closeBtn = document.createElement("button");
  closeBtn.setAttribute("type", "button");
  closeBtn.className = "btn small";
  closeBtn.textContent = "x";
  closeBtn.setAttribute("aria-label", "Dismiss");
  closeBtn.onclick = () => {
    clearTimeout(timer);
    toast.classList.add("fading");
    setTimeout(() => toast.remove(), 160);
  };
  actions.appendChild(closeBtn);
  toast.appendChild(actions);
  if (toastContainer) toastContainer.appendChild(toast);
  const timer = setTimeout(() => {
    toast.classList.add("fading");
    setTimeout(() => toast.remove(), 160);
  }, duration);
  return { element: toast, timer };
}

function addUndoableDelete(deletedTask, duration = 6000) {
  // push to pendingUndos
  const id = Date.now() + Math.random();
  const timerId = setTimeout(() => {
    // finalize removal by removing from pendingUndos
    pendingUndos = pendingUndos.filter((u) => u.id !== id);
    // Nothing else is needed: task already removed from tasks
  }, duration);
  pendingUndos.push({ id, task: deletedTask, timerId });
  const toast = showToast(`Task deleted: ${deletedTask.title}`, {
    type: "warning",
    duration,
    undoText: "Undo",
    onUndo: () => {
      // restore the task
      pendingUndos = pendingUndos.filter((u) => u.id !== id);
      clearTimeout(timerId);
      tasks.push(deletedTask);
      saveTasks();
      showPreview(deletedTask);
      showToast(`Restored: ${deletedTask.title}`, {
        type: "success",
        duration: 2500,
      });
    },
  });
}

function addUndoableClear(removedTasks, duration = 6000) {
  const id = Date.now() + Math.random();
  const timerId = setTimeout(() => {
    pendingUndos = pendingUndos.filter((u) => u.id !== id);
  }, duration);
  pendingUndos.push({ id, tasks: removedTasks, timerId, type: "clear" });
  showToast(`Cleared ${removedTasks.length} ended tasks`, {
    type: "warning",
    duration,
    undoText: "Undo",
    onUndo: () => {
      // Restore all
      pendingUndos = pendingUndos.filter((u) => u.id !== id);
      clearTimeout(timerId);
      tasks = tasks.concat(removedTasks);
      saveTasks();
      if (removedTasks.length) showPreview(removedTasks[0]);
      showToast(`Restored ${removedTasks.length} tasks`, {
        type: "success",
        duration: 2500,
      });
    },
  });
}
function showPreview(task) {
  if (!task) {
    previewContainer.innerHTML = "";
    previewContainer.classList.add("empty");
    return;
  }
  previewContainer.classList.remove("empty");
  const dt = new Date(task.timestamp);
  // Determine which action buttons to show depending on task.done and task.autoDone
  let actionsHtml = "";
  if (!task.done) {
    actionsHtml = `
      <button type="button" class="btn btn--primary" id="previewMarkDone">Mark Done</button>
      <button type="button" class="btn" id="previewModify">Modify</button>
      <button type="button" class="btn btn--danger" id="previewDelete">Delete</button>
      <button type="button" class="btn" id="previewClear">Clear</button>
    `;
  } else if (task.done && !task.autoDone) {
    // ended by the user
    actionsHtml = `
      <button type="button" class="btn btn--primary" id="previewMarkDone" disabled>Done</button>
      <button type="button" class="btn" id="previewModify">Modify</button>
      <button type="button" class="btn btn--danger" id="previewDelete">Delete</button>
      <button type="button" class="btn" id="previewClear">Clear</button>
    `;
  } else {
    // auto-ended -> no modify or mark done
    actionsHtml = `
      <button type="button" class="btn btn--danger" id="previewDelete">Delete</button>
      <button type="button" class="btn" id="previewClear">Clear</button>
    `;
  }

  previewContainer.innerHTML = `
    <div class="preview-card">
      <div class="preview-head">
        <div class="preview-title"><span class="preview-status" style="background:${
          task.done ? "#26a65b" : "#ff4b4b"
        }"></span>${task.title}</div>
        <div class="preview-time">${pad2(dt.getHours())}:${pad2(
    dt.getMinutes()
  )}&nbsp;${dt.toDateString()}</div>
      </div>
      <div class="preview-actions">
        ${actionsHtml}
      </div>
    </div>`;

  // Attach preview action handlers
  const previewMarkDone = $("previewMarkDone");
  if (previewMarkDone)
    previewMarkDone.onclick = () => {
      task.done = true;
      task.autoDone = false; // Ensure autoDone is false when user marks done
      saveTasks();
      showPreview(task);
      showToast(`Task marked done: ${task.title}`, { type: "success" });
    };
  const previewModify = $("previewModify");
  if (previewModify)
    previewModify.onclick = () => {
      openEditModal(task);
    };
  const previewDelete = $("previewDelete");
  if (previewDelete)
    previewDelete.onclick = async () => {
      const ok = await confirmDialog(
        "Delete this task? This action cannot be undone."
      );
      if (!ok) return;
      tasks = tasks.filter((t) => t.id !== task.id);
      saveTasks();
      showPreview(null);
      addUndoableDelete(task);
    };
  const previewClear = $("previewClear");
  if (previewClear)
    previewClear.onclick = () => {
      showPreview(null);
    };
  if (previewMarkDone)
    previewMarkDone.setAttribute(
      "aria-label",
      `${task.done ? "Done" : "Mark done"}: ${task.title}`
    );
  if (previewModify)
    previewModify.setAttribute("aria-label", `Modify ${task.title}`);
  if (previewDelete)
    previewDelete.setAttribute("aria-label", `Delete ${task.title}`);
  if (previewClear) previewClear.setAttribute("aria-label", `Close preview`);
}

// NOTE: The application now uses a modal to edit tasks instead of prompts.

function openEditModal(task) {
  if (!task) return;
  currentEditing = task;
  modalTitle.value = task.title;
  const d = new Date(task.timestamp);
  modalHours.value = d.getHours();
  modalMins.value = d.getMinutes();
  modalDay.value = pad2(d.getDate());
  modalMonth.value = d.getMonth();
  modalYear.value = d.getFullYear();
  editModal.classList.add("open");
  editModal.setAttribute("aria-hidden", "false");
  trapFocus(editModal);
}

function closeEditModal() {
  currentEditing = null;
  editModal.classList.remove("open");
  editModal.setAttribute("aria-hidden", "true");
  releaseFocus(editModal);
}

let currentEditing = null;
// Confirm modal elements and helper
const confirmModal = $("confirmModal");
const closeConfirm = $("closeConfirm");
const confirmMessageEl = $("confirmMessage");
const confirmOk = $("confirmOk");
const confirmCancel = $("confirmCancel");

function confirmDialog(message = "Are you sure?") {
  return new Promise((resolve) => {
    if (!confirmModal) return resolve(window.confirm(message));
    confirmMessageEl.textContent = message;
    confirmModal.classList.add("open");
    confirmModal.setAttribute("aria-hidden", "false");
    function cleanup() {
      confirmModal.classList.remove("open");
      confirmModal.setAttribute("aria-hidden", "true");
      confirmOk.removeEventListener("click", onOk);
      confirmCancel.removeEventListener("click", onCancel);
      closeConfirm.removeEventListener("click", onCancel);
      // release focus
      releaseFocus(confirmModal);
    }
    function onOk() {
      cleanup();
      resolve(true);
    }
    function onCancel() {
      cleanup();
      resolve(false);
    }
    confirmOk.addEventListener("click", onOk);
    confirmCancel.addEventListener("click", onCancel);
    closeConfirm.addEventListener("click", onCancel);
    // trap focus inside confirm modal
    trapFocus(confirmModal);
  });
}

// Focus trap utilities for accessibility
let _previousFocus = null;
let _trapHandler = null;
function trapFocus(modal) {
  if (!modal) return;
  _previousFocus = document.activeElement;
  const focusable = modal.querySelectorAll(
    'a[href], area[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), iframe, object, embed, [tabindex]:not([tabindex="-1"])'
  );
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (first) first.focus();
  _trapHandler = (e) => {
    if (e.key === "Tab") {
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  };
  modal.addEventListener("keydown", _trapHandler);
}

function releaseFocus(modal) {
  if (!modal) return;
  modal.removeEventListener("keydown", _trapHandler);
  _trapHandler = null;
  if (_previousFocus) _previousFocus.focus();
  _previousFocus = null;
}

function renderTasks() {
  pendingListContainer.innerHTML = "";
  endedListContainer.innerHTML = "";

  const pendingTasks = tasks
    .filter((t) => !t.done)
    .sort((a, b) => a.timestamp - b.timestamp);
  const endedTasks = tasks
    .filter((t) => t.done)
    .sort((a, b) => b.timestamp - a.timestamp);

  // Filter each list using taskFilter
  const filteredPending = pendingTasks.filter((t) =>
    t.title.toLowerCase().includes(taskFilter)
  );
  const filteredEnded = endedTasks.filter((t) =>
    t.title.toLowerCase().includes(taskFilter)
  );
  filteredPending.forEach((task) => {
    const div = document.createElement("div");
    div.className = "task-item";

    const statusDot = document.createElement("span");
    statusDot.className = "task-status";
    statusDot.style.backgroundColor = task.done ? "#26a65b" : "#ff4b4b";
    statusDot.title = task.done ? "Completed" : "Pending";
    const taskText = document.createElement("span");
    taskText.className = "task-text";
    const dt = new Date(task.timestamp);
    taskText.textContent = `${task.title} — ${pad2(dt.getHours())}:${pad2(
      dt.getMinutes()
    )}, ${dt.toDateString()}`;
    taskText.setAttribute("tabindex", "0");
    taskText.setAttribute("role", "button");
    taskText.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") showPreview(task);
    });
    if (task.done) {
      div.classList.add("done");
    }
    div.appendChild(statusDot);
    div.appendChild(taskText);
    if (task.autoDone) {
      const badge = document.createElement("span");
      badge.className = "task-badge";
      badge.textContent = "Auto-ended";
      badge.style.marginLeft = "12px";
      badge.style.color = "#777";
      badge.style.fontSize = "0.85rem";
      div.appendChild(badge);
    }

    // Done button
    const doneBtn = document.createElement("button");
    doneBtn.setAttribute("type", "button");
    doneBtn.className = "btn btn--primary";
    doneBtn.textContent = task.done ? "Done" : "Mark Done";
    doneBtn.disabled = task.done;
    doneBtn.setAttribute(
      "aria-label",
      `${task.done ? "Done" : "Mark done"}: ${task.title}`
    );
    doneBtn.onclick = () => {
      task.done = true;
      // If user marks as done manually, it is not an auto-ended task
      task.autoDone = false;
      saveTasks();
      showPreview(task);
      showToast(`Task marked done: ${task.title}`, { type: "success" });
    };
    div.appendChild(doneBtn);

    // Modify button
    const modifyBtn = document.createElement("button");
    modifyBtn.setAttribute("type", "button");
    modifyBtn.setAttribute("type", "button");
    modifyBtn.className = "btn";
    modifyBtn.textContent = "Modify";
    modifyBtn.disabled = task.done;
    modifyBtn.style.marginLeft = "5px";
    modifyBtn.onclick = () => openEditModal(task);
    modifyBtn.setAttribute("aria-label", `Modify ${task.title}`);
    div.appendChild(modifyBtn);

    // Delete button
    const deleteBtn = document.createElement("button");
    deleteBtn.setAttribute("type", "button");
    deleteBtn.setAttribute("type", "button");
    deleteBtn.className = "btn btn--danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.style.marginLeft = "5px";
    deleteBtn.setAttribute("aria-label", `Delete ${task.title}`);
    deleteBtn.onclick = async () => {
      const ok = await confirmDialog(
        "Delete this task? You can undo for a few seconds."
      );
      if (!ok) return;
      tasks = tasks.filter((t) => t.id !== task.id);
      saveTasks();
      showPreview(null);
      addUndoableDelete(task);
    };
    div.appendChild(deleteBtn);

    // Show preview when text is clicked
    taskText.onclick = () => showPreview(task);
    pendingListContainer.appendChild(div);
  });

  if (filteredPending.length === 0) {
    const emptyP = document.createElement("p");
    emptyP.className = "no-tasks";
    emptyP.textContent = "No pending tasks.";
    pendingListContainer.appendChild(emptyP);
  }
  if (filteredEnded.length === 0) {
    const emptyE = document.createElement("p");
    emptyE.className = "no-tasks";
    emptyE.textContent = "No ended tasks.";
    endedListContainer.appendChild(emptyE);
  }
  // Append ended/completed tasks after pending
  filteredEnded.forEach((task) => {
    const div = document.createElement("div");
    div.className = "task-item done";

    const statusDot = document.createElement("span");
    statusDot.className = "task-status";
    statusDot.style.backgroundColor = task.done ? "#26a65b" : "#ff4b4b";
    statusDot.title = task.done ? "Completed" : "Pending";
    const taskText = document.createElement("span");
    taskText.className = "task-text";
    const dt = new Date(task.timestamp);
    taskText.textContent = `${task.title} — ${pad2(dt.getHours())}:${pad2(
      dt.getMinutes()
    )}, ${dt.toDateString()}`;

    // If task ended by auto event, do not show Modify or Undo buttons
    let modifyBtn = null;
    let undoBtn = null;
    if (!task.autoDone) {
      modifyBtn = document.createElement("button");
      modifyBtn.className = "btn";
      modifyBtn.textContent = "Modify";
      modifyBtn.disabled = task.done;
      modifyBtn.style.marginLeft = "5px";
      modifyBtn.onclick = () => openEditModal(task);
      undoBtn = document.createElement("button");
      undoBtn.setAttribute("type", "button");
      undoBtn.className = "btn btn--undo";
      undoBtn.textContent = "Undo";
      undoBtn.style.marginLeft = "5px";
      undoBtn.onclick = () => {
        task.done = false;
        task.autoDone = false;
        saveTasks();
        showPreview(task);
      };
    }
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn btn--danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.style.marginLeft = "5px";
    deleteBtn.onclick = async () => {
      const ok = await confirmDialog(
        "Delete this task? You can undo for a few seconds."
      );
      if (!ok) return;
      tasks = tasks.filter((t) => t.id !== task.id);
      saveTasks();
      showPreview(null);
      addUndoableDelete(task);
    };
    div.appendChild(statusDot);
    div.appendChild(taskText);
    if (modifyBtn) {
      modifyBtn.setAttribute("aria-label", `Modify ${task.title}`);
      div.appendChild(modifyBtn);
    }
    if (undoBtn) {
      undoBtn.setAttribute("aria-label", `Undo ${task.title}`);
      div.appendChild(undoBtn);
    }
    div.appendChild(deleteBtn);
    taskText.onclick = () => showPreview(task);
    taskText.setAttribute("tabindex", "0");
    taskText.setAttribute("role", "button");
    taskText.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") showPreview(task);
    });
    endedListContainer.appendChild(div);
  });
}

// -----------------------------
// Add Task
// -----------------------------
addBtn.onclick = () => {
  const title = titleInput.value.trim();
  if (!title) return alert("Please enter a task title.");

  const timestamp = getSelectedTimestamp();
  if (isNaN(timestamp)) return alert("Please fill all date and time fields.");
  if (timestamp <= Date.now()) return alert("❌ Cannot pick a past date/time.");

  const task = {
    id: Date.now(),
    title,
    timestamp,
    done: false,
    autoDone: false,
  };
  tasks.push(task);
  saveTasks();
  showPreview(task);
  // reset input fields after adding
  resetFormFields();
  showToast(`Task added: ${task.title}`, { type: "success" });
};

// Search handler
if (taskSearch) {
  taskSearch.oninput = (e) => {
    taskFilter = e.target.value.trim().toLowerCase();
    renderTasks();
  };
}

// Clear ended tasks handler
if (clearEndedBtn) {
  clearEndedBtn.onclick = async () => {
    const ok = await confirmDialog(
      "Clear all ended tasks? You can undo for a few seconds."
    );
    if (!ok) return;
    const removed = tasks.filter((t) => t.done);
    tasks = tasks.filter((t) => !t.done);
    saveTasks();
    showPreview(null);
    if (removed.length) addUndoableClear(removed);
  };
}

// Modal behavior
if (closeModalBtn) closeModalBtn.onclick = closeEditModal;
if (cancelModalBtn) cancelModalBtn.onclick = closeEditModal;
if (saveModalBtn) {
  saveModalBtn.onclick = () => {
    if (!currentEditing) return closeEditModal();
    const newTitle = modalTitle.value.trim();
    const y = parseInt(modalYear.value);
    const m = parseInt(modalMonth.value);
    const d = parseInt(modalDay.value);
    const h = parseInt(modalHours.value);
    const mn = parseInt(modalMins.value);
    if (!newTitle) return alert("Please enter a title");
    const ts = new Date(y, m, d, h, mn, 0).getTime();
    if (isNaN(ts) || ts <= Date.now()) return alert("Invalid date/time");
    currentEditing.title = newTitle;
    currentEditing.timestamp = ts;
    currentEditing.autoDone = false;
    saveTasks();
    showPreview(currentEditing);
    closeEditModal();
    showToast(`Task updated: ${currentEditing.title}`, { type: "success" });
  };
}

// Initialize empty preview state
showPreview(null);

// Close modal on Escape
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (editModal && editModal.classList.contains("open"))
      return closeEditModal();
    if (confirmModal && confirmModal.classList.contains("open"))
      return confirmCancel && confirmCancel.click();
  }
});

// Close modal when clicking outside modal content
if (editModal) {
  editModal.addEventListener("click", (ev) => {
    if (ev.target === editModal) closeEditModal();
  });
}
// Close confirm when clicking outside
if (confirmModal) {
  confirmModal.addEventListener("click", (ev) => {
    if (ev.target === confirmModal) confirmCancel && confirmCancel.click();
  });
}

function resetFormFields() {
  // Clear text and numeric inputs
  titleInput.value = "";
  hoursInput.value = "";
  minsInput.value = "";
  // Reset selects to the default blank index
  daySelect.selectedIndex = 0;
  monthSelect.selectedIndex = 0;
  yearSelect.selectedIndex = 0;
}

// Render tasks on page load
renderTasks();
showPreview(null);

// // Ask for notification permission on load
// if ("Notification" in window) {
//   Notification.requestPermission().then((perm) => {
//     console.log("Notification permission:", perm);
//   });
// }

// // Call this when task is added:
// function scheduleNotification(title, dateTime) {
//   const target = new Date(dateTime).getTime();
//   const now = Date.now();
//   const timeout = target - now;

//   if (timeout <= 0) {
//     console.log("Time already passed");
//     return;
//   }

//   console.log("Notification scheduled in:", timeout, "ms");

//   setTimeout(() => {
//     if (Notification.permission === "granted") {
//       navigator.serviceWorker.getRegistration().then((reg) => {
//         reg.showNotification("Task Reminder", {
//           body: `Time for: ${title}`,
//           icon: "/manifest_and_icons/icon512_rounded.png",
//           vibrate: [200, 100, 200],
//           tag: "todo-reminder",
//         });
//       });
//     }
//   }, timeout);
// }

// ////////////////////////////////////////////////////

// if ("serviceWorker" in navigator) {
//   console.log("supported");
//   window.addEventListener("load", (event) => {
//     navigator.serviceWorker
//       .register("sw.js") //,{scope:'/Pages/'}
//       .then((reg) => {
//         console.log("service worker registered successfully", reg);
//       })
//       .catch((err) => {
//         console.log(err);
//       });
//   });
// }

// // Populate day options
// const daySelect = document.getElementById("dayInput");
// for (let i = 1; i <= 31; i++) {
//   daySelect.innerHTML += `<option>${i}</option>`;
// }

// // Populate year options
// const yearSelect = document.getElementById("yearInput");
// for (let y = 2020; y <= 2035; y++) {
//   yearSelect.innerHTML += `<option>${y}</option>`;
// }

// // Clear preview box
// document.getElementById("clearPreview").onclick = () => {
//   document.getElementById("taskPreview").textContent = "No task selected.";
// };

// // Add Task button
// document.getElementById("addTaskBtn").onclick = () => {
//   const title = document.getElementById("titleInput").value;
//   const hours = document.getElementById("hoursInput").value;
//   const mins = document.getElementById("minsInput").value;
//   const day = document.getElementById("dayInput").value;
//   const month = document.getElementById("monthInput").value;
//   const year = document.getElementById("yearInput").value;

//   if (!title) {
//     alert("Please enter a task title.");
//     return;
//   }

//   const display = `${title} — ${hours}h ${mins}m, ${month} ${day}, ${year}`;
//   document.getElementById("taskPreview").textContent = display;

//   const dateStr = `${year}-${month}-${day} ${hours}:${mins}:00`;

//   scheduleNotification(title, dateStr);

//   alert("Task added with reminder!");
// };
