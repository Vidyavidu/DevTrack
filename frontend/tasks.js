
const API_URL = "/tasks";

let tasks = [];
let distributionChart = null;
let productivityChart = null;

let statusFilter = "All";
let priorityFilter = "All";
let searchQuery = "";
let sortOrder = "default";
let editingTaskId = null;


// =====================================
// DATE HELPERS
// =====================================

function parseLocalDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function isValidDate(dateString) {
    if (!dateString) return true;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
        return false;
    }

    const date = parseLocalDate(dateString);
    const [year, month, day] = dateString.split("-").map(Number);

    return date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day;
}

function getToday() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
}

function formatDate(dateString) {
    return parseLocalDate(dateString).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// =====================================
// LOAD TASKS
// =====================================

async function loadTasks() {
    const taskList = document.getElementById("taskList");

    try {
        tasks = await apiRequest(API_URL);

        displayTasks();
        displayUpcomingDeadlines();
        updateStats();
        updateCharts();

    } catch (error) {
        console.error("Unable to load tasks:", error);

        if (taskList) {
            taskList.innerHTML =
                `<p class="empty-message">${escapeHTML(error.message)}</p>`;
        }
    }
}


// =====================================
// ADD TASK
// =====================================

async function addTask() {
    const nameInput = document.getElementById("taskInput");
    const priorityInput = document.getElementById("taskPriority");
    const dueDateInput = document.getElementById("taskDueDate");

    const name = nameInput.value.trim();
    const priority = priorityInput.value;
    const dueDate = dueDateInput.value;

    if (!name) {
        alert("Please enter a task name.");
        return;
    }

    if (dueDate && !isValidDate(dueDate)) {
        alert("Please enter a valid due date.");
        return;
    }

    try {
        await apiRequest(API_URL, {
            method: "POST",
            body: JSON.stringify({
                name,
                priority,
                due_date: dueDate || null
            })
        });

        nameInput.value = "";
        priorityInput.value = "Medium";
        dueDateInput.value = "";

        await loadTasks();

    } catch (error) {
        console.error(error);
        alert(error.message || "Unable to add task.");
    }
}


// =====================================
// DISPLAY TASKS
// =====================================

function displayTasks() {
    const taskList = document.getElementById("taskList");

    if (!taskList) return;

    let filteredTasks = tasks.filter(task => {
        const matchesSearch = task.name
            .toLowerCase()
            .includes(searchQuery.toLowerCase());

        const matchesPriority =
            priorityFilter === "All" ||
            task.priority === priorityFilter;

        const matchesStatus =
            statusFilter === "All" ||
            (statusFilter === "Completed" && task.completed) ||
            (statusFilter === "Pending" && !task.completed);

        return matchesSearch && matchesPriority && matchesStatus;
    });

    if (sortOrder !== "default") {
        filteredTasks.sort((a, b) => {
            if (!a.due_date && !b.due_date) return 0;
            if (!a.due_date) return 1;
            if (!b.due_date) return -1;

            return sortOrder === "due-asc"
                ? a.due_date.localeCompare(b.due_date)
                : b.due_date.localeCompare(a.due_date);
        });
    }

    if (filteredTasks.length === 0) {
        taskList.innerHTML = `
            <p class="empty-message">
                ${searchQuery
                    ? "No matching tasks found."
                    : "No tasks yet. Add your first task!"}
            </p>`;
        return;
    }

    taskList.innerHTML = filteredTasks.map(task => {
        const priority = task.priority || "Medium";
        let dueDateHTML = "";

        if (task.due_date) {
            const dueDate = parseLocalDate(task.due_date);
            const today = getToday();

            let status = "Upcoming";
            let statusClass = "upcoming";

            if (task.completed) {
                status = "Completed";
                statusClass = "completed-status";
            } else if (dueDate < today) {
                status = "Overdue";
                statusClass = "overdue";
            } else if (dueDate.getTime() === today.getTime()) {
                status = "Due Today";
                statusClass = "due-today";
            }

            dueDateHTML = `
                <div class="task-deadline">
                    <span class="task-due-date">
                        Due: ${formatDate(task.due_date)}
                    </span>
                    <span class="deadline-status ${statusClass}">
                        ${status}
                    </span>
                </div>`;
        }

        return `
            <div class="task-item">
                <div class="task-details">
                    <span class="task-name ${task.completed ? "completed" : ""}">
                        ${escapeHTML(task.name)}
                    </span>

                    <span class="priority-badge ${priority.toLowerCase()}">
                        ${escapeHTML(priority)} Priority
                    </span>

                    ${dueDateHTML}
                </div>

                <div class="task-actions">
                    <button type="button" data-action="edit"
                        data-id="${task.id}">Edit</button>

                    <button type="button" data-action="toggle"
                        data-id="${task.id}">
                        ${task.completed ? "Undo" : "Complete"}
                    </button>

                    <button type="button" data-action="delete"
                        data-id="${task.id}">Delete</button>
                </div>
            </div>`;
    }).join("");
}


// =====================================
// UPCOMING DEADLINES
// =====================================

function displayUpcomingDeadlines() {
    const deadlineList =
        document.getElementById("upcomingDeadlinesList");

    if (!deadlineList) return;

    const deadlineTasks = tasks
        .filter(task => !task.completed && task.due_date)
        .sort((a, b) => a.due_date.localeCompare(b.due_date));

    if (deadlineTasks.length === 0) {
        deadlineList.innerHTML = `
            <p class="empty-message">
                No pending deadlines. You're all caught up!
            </p>`;
        return;
    }

    deadlineList.innerHTML = deadlineTasks.map(task => {
        const dueDate = parseLocalDate(task.due_date);
        const today = getToday();

        let status = "Upcoming";
        let statusClass = "upcoming";

        if (dueDate < today) {
            status = "Overdue";
            statusClass = "overdue";
        } else if (dueDate.getTime() === today.getTime()) {
            status = "Due Today";
            statusClass = "due-today";
        }

        const priority = task.priority || "Medium";

        return `
            <div class="upcoming-deadline-item">
                <div class="upcoming-deadline-details">
                    <span class="upcoming-task-name">
                        ${escapeHTML(task.name)}
                    </span>
                    <span class="priority-badge ${priority.toLowerCase()}">
                        ${escapeHTML(priority)} Priority
                    </span>
                </div>

                <div class="upcoming-deadline-info">
                    <span class="task-due-date">
                        ${formatDate(task.due_date)}
                    </span>
                    <span class="deadline-status ${statusClass}">
                        ${status}
                    </span>
                </div>
            </div>`;
    }).join("");
}


// =====================================
// EDIT TASK
// =====================================

function editTask(id) {
    const task = tasks.find(item => item.id === Number(id));

    if (!task) return;

    editingTaskId = task.id;

    document.getElementById("editTaskName").value = task.name;
    document.getElementById("editTaskPriority").value =
        task.priority || "Medium";
    document.getElementById("editTaskDueDate").value =
        task.due_date || "";

    document.getElementById("editTaskModal").style.display = "flex";
}

function closeEditModal() {
    document.getElementById("editTaskModal").style.display = "none";
    document.getElementById("editTaskForm").reset();

    editingTaskId = null;
}

async function saveEditedTask(event) {
    event.preventDefault();

    if (editingTaskId === null) return;

    const name = document.getElementById("editTaskName").value.trim();
    const priority = document.getElementById("editTaskPriority").value;
    const dueDate = document.getElementById("editTaskDueDate").value;

    if (!name) {
        alert("Task name cannot be empty.");
        return;
    }

    if (dueDate && !isValidDate(dueDate)) {
        alert("Please enter a valid due date.");
        return;
    }

    try {
        await apiRequest(`${API_URL}/${editingTaskId}`, {
            method: "PUT",
            body: JSON.stringify({
                name,
                priority,
                due_date: dueDate || null
            })
        });

        closeEditModal();
        await loadTasks();

    } catch (error) {
        console.error(error);
        alert(error.message || "Unable to update task.");
    }
}


// =====================================
// COMPLETE / UNDO
// =====================================

async function toggleTask(id, completed) {
    try {
        await apiRequest(`${API_URL}/${id}`, {
            method: "PUT",
            body: JSON.stringify({ completed })
        });

        await loadTasks();

    } catch (error) {
        console.error(error);
        alert(error.message || "Unable to update task.");
    }
}


// =====================================
// DELETE TASK
// =====================================

async function deleteTask(id) {
    if (!confirm("Are you sure you want to delete this task?")) {
        return;
    }

    try {
        await apiRequest(`${API_URL}/${id}`, {
            method: "DELETE"
        });

        await loadTasks();

    } catch (error) {
        console.error(error);
        alert(error.message || "Unable to delete task.");
    }
}


// =====================================
// TASK STATISTICS
// =====================================

function updateStats() {
    const total = tasks.length;
    const completed = tasks.filter(task => Boolean(task.completed)).length;
    const pending = total - completed;

    const rate = total === 0
        ? 0
        : Math.round((completed / total) * 100);

    document.getElementById("totalTasks").textContent = total;
    document.getElementById("completedTasks").textContent = completed;
    document.getElementById("pendingTasks").textContent = pending;
    document.getElementById("completionRate").textContent = rate + "%";
}


// =====================================
// CHARTS
// =====================================

function createDistributionChart() {
    const canvas = document.getElementById("taskDistributionChart");
    if (!canvas || typeof Chart === "undefined") return;

    distributionChart = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: ["Completed", "Pending"],
            datasets: [{
                data: [0, 0],
                backgroundColor: ["#CDAD69", "#89612B"],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

function createProductivityChart() {
    const canvas = document.getElementById("productivityChart");
    if (!canvas || typeof Chart === "undefined") return;

    productivityChart = new Chart(canvas, {
        type: "bar",
        data: {
            labels: ["Total", "Completed", "Pending"],
            datasets: [{
                label: "Tasks",
                data: [0, 0, 0],
                backgroundColor: ["#AC8B56", "#CDAD69", "#89612B"],
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { precision: 0 }
                }
            }
        }
    });
}

function updateCharts() {
    const completed = tasks.filter(task => Boolean(task.completed)).length;
    const pending = tasks.length - completed;

    if (distributionChart) {
        distributionChart.data.datasets[0].data = [completed, pending];
        distributionChart.update();
    }

    if (productivityChart) {
        productivityChart.data.datasets[0].data = [
            tasks.length,
            completed,
            pending
        ];
        productivityChart.update();
    }
}


// =====================================
// EVENT LISTENERS
// =====================================

document.addEventListener("DOMContentLoaded", () => {

    document.getElementById("addTaskBtn")
        ?.addEventListener("click", addTask);

    document.getElementById("taskInput")
        ?.addEventListener("keydown", event => {
            if (event.key === "Enter") addTask();
        });

    document.getElementById("taskSearch")
        ?.addEventListener("input", event => {
            searchQuery = event.target.value.trim();
            displayTasks();
        });

    document.getElementById("priorityFilter")
        ?.addEventListener("change", event => {
            priorityFilter = event.target.value;
            displayTasks();
        });

    document.getElementById("statusFilter")
        ?.addEventListener("change", event => {
            statusFilter = event.target.value;
            displayTasks();
        });

    document.getElementById("sortTasks")
        ?.addEventListener("change", event => {
            sortOrder = event.target.value;
            displayTasks();
        });

    document.getElementById("editTaskForm")
        ?.addEventListener("submit", saveEditedTask);

    document.getElementById("editTaskModal")
        ?.addEventListener("click", event => {
            if (event.target.id === "editTaskModal") {
                closeEditModal();
            }
        });

    document.getElementById("taskList")
        ?.addEventListener("click", event => {
            const button = event.target.closest("button[data-action]");
            if (!button) return;

            const id = Number(button.dataset.id);
            const action = button.dataset.action;

            if (action === "edit") editTask(id);

            if (action === "toggle") {
                const task = tasks.find(item => item.id === id);
                if (task) toggleTask(id, !task.completed);
            }

            if (action === "delete") deleteTask(id);
        });

    createDistributionChart();
    createProductivityChart();

    loadTasks();
});
