
const API_URL = "http://127.0.0.1:5000/api/tasks";
const DASHBOARD_URL = "http://127.0.0.1:5000/api/dashboard";

let tasks = [];
let distributionChart = null;
let productivityChart = null;
let statusFilter = "All";
let searchQuery = "";
let priorityFilter = "All";
let sortOrder = "default";


// =====================================
// 1. LOAD TASKS
// =====================================

async function loadTasks() {
    try {
        const response = await fetch(API_URL);

        if (!response.ok) {
            throw new Error("Unable to load tasks");
        }

        tasks = await response.json();

        displayTasks();
        displayUpcomingDeadlines();

        await updateStats();
        updateCharts();

    } catch (error) {
        console.error("Error loading tasks:", error);
    }
}


// =====================================
// 2. ADD TASK
// =====================================

async function addTask() {
    const taskInput = document.getElementById("taskInput");
    const priorityInput = document.getElementById("taskPriority");
    const dueDateInput = document.getElementById("taskDueDate");

    const taskName = taskInput.value.trim();
    const priority = priorityInput.value;
    const dueDate = dueDateInput.value;

    if (!taskName) {
        alert("Please enter a task!");
        return;
    }

    try {
        const response = await fetch(API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: taskName,
                priority: priority,
                due_date: dueDate || null
            })
        });

        if (!response.ok) {
            throw new Error("Unable to add task");
        }

        taskInput.value = "";
        priorityInput.value = "Medium";
        dueDateInput.value = "";

        await loadTasks();

    } catch (error) {
        console.error("Error adding task:", error);
        alert("Something went wrong while adding the task.");
    }
}


// =====================================
// 3. DISPLAY TASKS
// =====================================


function displayTasks() {
    const taskList = document.getElementById("taskList");

    taskList.innerHTML = "";

    // Filter tasks based on search
    const filteredTasks = tasks.filter(task => {

    const matchesSearch = task.name
        .toLowerCase()
        .includes(searchQuery.toLowerCase());

    const matchesPriority =
        priorityFilter === "All" || task.priority === priorityFilter;

    const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Completed" && task.completed) ||
        (statusFilter === "Pending" && !task.completed);

    return matchesSearch && matchesPriority && matchesStatus;
});

const sortedTasks = [...filteredTasks];

if (sortOrder !== "default") {
    sortedTasks.sort((a, b) => {

        // Tasks without due dates go to the bottom
        if (!a.due_date && !b.due_date) return 0;
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;

        const dateA = new Date(a.due_date);
        const dateB = new Date(b.due_date);

        if (sortOrder === "due-asc") {
            return dateA - dateB;
        }

        return dateB - dateA;
    });
}
    

    if (filteredTasks.length === 0) {
        taskList.innerHTML = `
            <p class="empty-message">
                ${searchQuery
                    ? "No matching tasks found!"
                    : "No tasks yet. Add your first task!"}
            </p>
        `;
        return;
    }

    sortedTasks.forEach(task => {
        const taskItem = document.createElement("div");
        taskItem.className = "task-item";

        const priorityClass = task.priority.toLowerCase();

        let dueDateHTML = "";

        if (task.due_date) {
            const dueDate = parseLocalDate(task.due_date);

            const formattedDate = dueDate.toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric"
            });

            const today = new Date();
            today.setHours(0, 0, 0, 0);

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
                        Due: ${formattedDate}
                    </span>

                    <span class="deadline-status ${statusClass}">
                        ${status}
                    </span>
                </div>
            `;
        }

        taskItem.innerHTML = `
            <div class="task-details">

                <span class="task-name ${task.completed ? "completed" : ""}">
                    ${escapeHTML(task.name)}
                </span>

                <span class="priority-badge ${priorityClass}">
                    ${escapeHTML(task.priority)} Priority
                </span>

                ${dueDateHTML}

            </div>

            <div class="task-actions">

                <button onclick="editTask(${task.id})">
                    Edit
                </button>

                <button onclick="toggleTask(${task.id}, ${!task.completed})">
                    ${task.completed ? "Undo" : "Complete"}
                </button>

                <button onclick="deleteTask(${task.id})">
                    Delete
                </button>

            </div>
        `;

        taskList.appendChild(taskItem);
    });
}


// =====================================
// 4. DISPLAY UPCOMING DEADLINES
// =====================================

function displayUpcomingDeadlines() {
    const deadlineList = document.getElementById("upcomingDeadlinesList");

    if (!deadlineList) return;

    deadlineList.innerHTML = "";

    const deadlineTasks = tasks
        .filter(task => !task.completed && task.due_date)
        .sort((a, b) => a.due_date.localeCompare(b.due_date));

    if (deadlineTasks.length === 0) {
        deadlineList.innerHTML = `
            <p class="empty-message">
                No pending deadlines. You're all caught up!
            </p>
        `;
        return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    deadlineTasks.forEach(task => {
        const dueDate = parseLocalDate(task.due_date);

        const formattedDate = dueDate.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });

        let status = "Upcoming";
        let statusClass = "upcoming";

        if (dueDate < today) {
            status = "Overdue";
            statusClass = "overdue";
        } else if (dueDate.getTime() === today.getTime()) {
            status = "Due Today";
            statusClass = "due-today";
        }

        const deadlineItem = document.createElement("div");

        deadlineItem.className = "upcoming-deadline-item";

        deadlineItem.innerHTML = `
            <div class="upcoming-deadline-details">

                <span class="upcoming-task-name">
                    ${escapeHTML(task.name)}
                </span>

                <span class="priority-badge ${task.priority.toLowerCase()}">
                    ${escapeHTML(task.priority)} Priority
                </span>

            </div>

            <div class="upcoming-deadline-info">

                <span class="task-due-date">
                    ${formattedDate}
                </span>

                <span class="deadline-status ${statusClass}">
                    ${status}
                </span>

            </div>
        `;

        deadlineList.appendChild(deadlineItem);
    });
}


// =====================================
// 5. DATE HELPER
// =====================================

function parseLocalDate(dateString) {
    const [year, month, day] = dateString.split("-");

    return new Date(
        Number(year),
        Number(month) - 1,
        Number(day)
    );
}



// Validate actual calendar date
function isValidDate(dateString) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
        return false;
    }

    const date = parseLocalDate(dateString);

    const [year, month, day] = dateString.split("-").map(Number);

    return (
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day
    );
}


// =====================================
// 6. ESCAPE HTML
// =====================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// =====================================
// 7. EDIT TASK
// =====================================


let editingTaskId = null;


// Open Edit Modal
function editTask(id) {
    const task = tasks.find(task => task.id === id);

    if (!task) return;

    editingTaskId = id;

    document.getElementById("editTaskName").value = task.name;
    document.getElementById("editTaskPriority").value = task.priority;
    document.getElementById("editTaskDueDate").value = task.due_date || "";

    const modal = document.getElementById("editTaskModal");

    modal.style.display = "flex";
}


// Close Edit Modal
function closeEditModal() {
    document.getElementById("editTaskModal").style.display = "none";

    editingTaskId = null;

    document.getElementById("editTaskForm").reset();
}


// Save Edited Task
async function saveEditedTask(event) {
    event.preventDefault();

    if (editingTaskId === null) return;

    const name = document.getElementById("editTaskName").value.trim();
    const priority = document.getElementById("editTaskPriority").value;
    const dueDate = document.getElementById("editTaskDueDate").value;

    if (!name) {
        alert("Task name cannot be empty!");
        return;
    }

    if (dueDate && !isValidDate(dueDate)) {
        alert("Please enter a valid deadline.");
        return;
    }

    const updates = [
        { name: name },
        { priority: priority },
        { due_date: dueDate || null }
    ];

    try {
        for (const update of updates) {
            const response = await fetch(`${API_URL}/${editingTaskId}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(update)
            });

            if (!response.ok) {
                throw new Error("Unable to update task");
            }
        }

        closeEditModal();

        await loadTasks();

        alert("Task updated successfully!");

    } catch (error) {
        console.error("Error editing task:", error);
        alert("Unable to save changes. Please try again.");
    }
}


// Connect modal form
document.getElementById("editTaskForm").addEventListener(
    "submit",
    saveEditedTask
);


// Close modal when clicking outside
document.getElementById("editTaskModal").addEventListener(
    "click",
    function(event) {
        if (event.target === this) {
            closeEditModal();
        }
    }
);



// =====================================
// 8. COMPLETE / UNDO TASK
// =====================================

async function toggleTask(id, completed) {
    try {
        const response = await fetch(`${API_URL}/${id}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ completed })
        });

        if (!response.ok) {
            throw new Error("Unable to update task");
        }

        await loadTasks();

    } catch (error) {
        console.error("Error updating task:", error);
    }
}


// =====================================
// 9. DELETE TASK
// =====================================

async function deleteTask(id) {
    if (!confirm("Are you sure you want to delete this task?")) {
        return;
    }

    try {
        const response = await fetch(`${API_URL}/${id}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error("Unable to delete task");
        }

        await loadTasks();

    } catch (error) {
        console.error("Error deleting task:", error);
    }
}


// =====================================
// 10. UPDATE DASHBOARD STATISTICS
// =====================================

async function updateStats() {
    try {
        const response = await fetch(DASHBOARD_URL);

        if (!response.ok) {
            throw new Error("Unable to fetch statistics");
        }

        const data = await response.json();

        document.getElementById("totalTasks").textContent =
            data.total_tasks;

        document.getElementById("completedTasks").textContent =
            data.completed_tasks;

        document.getElementById("pendingTasks").textContent =
            data.pending_tasks;

        const rate = data.total_tasks === 0
            ? 0
            : Math.round(
                (data.completed_tasks / data.total_tasks) * 100
            );

        document.getElementById("completionRate").textContent =
            rate + "%";

    } catch (error) {
        console.error("Error updating statistics:", error);
    }
}


// =====================================
// 11. CREATE DISTRIBUTION CHART
// =====================================

function createDistributionChart() {
    const canvas = document.getElementById("taskDistributionChart");

    if (!canvas) return;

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


// =====================================
// 12. CREATE PRODUCTIVITY CHART
// =====================================

function createProductivityChart() {
    const canvas = document.getElementById("productivityChart");

    if (!canvas) return;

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
                legend: {
                    display: false
                }
            },

            scales: {
                y: {
                    beginAtZero: true,

                    ticks: {
                        precision: 0
                    }
                }
            }
        }
    });
}


// =====================================
// 13. UPDATE CHARTS
// =====================================

function updateCharts() {
    const completed = tasks.filter(
        task => Boolean(task.completed)
    ).length;

    const pending = tasks.length - completed;

    if (distributionChart) {
        distributionChart.data.datasets[0].data = [
            completed,
            pending
        ];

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
// 14. EVENT LISTENERS
// =====================================

const addTaskButton = document.getElementById("addTaskBtn");
const taskInput = document.getElementById("taskInput");

if (addTaskButton) {
    addTaskButton.addEventListener("click", addTask);
}

if (taskInput) {
    taskInput.addEventListener("keypress", event => {
        if (event.key === "Enter") {
            addTask();
        }
    });
}
const taskSearch = document.getElementById("taskSearch");

if (taskSearch) {
    taskSearch.addEventListener("input", function () {
        searchQuery = this.value.trim();
        displayTasks();
    });
}

const priorityFilterSelect = document.getElementById("priorityFilter");

if (priorityFilterSelect) {
    priorityFilterSelect.addEventListener("change", function () {
        priorityFilter = this.value;
        displayTasks();
    });
}

const statusFilterSelect = document.getElementById("statusFilter");

if (statusFilterSelect) {
    statusFilterSelect.addEventListener("change", function () {
        statusFilter = this.value;
        displayTasks();
    });
}

const sortTasksSelect = document.getElementById("sortTasks");

if (sortTasksSelect) {
    sortTasksSelect.addEventListener("change", function () {
        sortOrder = this.value;
        displayTasks();
    });
}


// =====================================
// 15. START DASHBOARD
// =====================================

if (typeof Chart !== "undefined") {
    createDistributionChart();
    createProductivityChart();
} else {
    console.error("Chart.js is not loaded.");
}

loadTasks();
