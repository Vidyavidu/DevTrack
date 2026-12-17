
const API_BASE = "http://127.0.0.1:5000/api";

const NAV_ITEMS = [
    { name: "Overview", file: "index.html", icon: "◈" },
    { name: "My Projects", file: "projects.html", icon: "▣" },
    { name: "Learning Tracks", file: "learning.html", icon: "▤" },
    { name: "Session Logger", file: "sessions.html", icon: "◉" },
    { name: "Learning Journal", file: "journal.html", icon: "✎" },
    { name: "Analytics", file: "analytics.html", icon: "▥" },
    { name: "My Tasks", file: "tasks.html", icon: "☑" },
];

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        credentials: "include",
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.replace("login.html");
        throw new Error("Please log in again.");
    }

    if (!response.ok) {
        throw new Error(data.error || "Something went wrong.");
    }

    return data;
}

async function checkAuthentication() {
    try {
        const user = await apiRequest("/auth/me");
        buildWorkspace(user);
        return user;
    } catch (error) {
        if (error.message !== "Please log in again.") {
            console.error("Authentication error:", error);
        }
        return null;
    }
}

function buildWorkspace(user) {
    const sidebar = document.getElementById("sidebarMount");
    const userName = escapeText(user.username);
    const initial = user.username.charAt(0).toUpperCase();

    const currentPage = window.location.pathname
        .split("/")
        .pop() || "index.html";

    sidebar.innerHTML = `
        <aside class="workspace-sidebar">
            <div class="logo">
                <span class="logo-icon">D</span>
                <h2>DevTrack<span>.</span></h2>
            </div>

            <p class="sidebar-label">MY WORKSPACE</p>

            <nav class="workspace-nav">
                ${NAV_ITEMS.map(item => `
                    <a href="${item.file}"
                       class="${currentPage === item.file ? "active" : ""}">
                        <span>${item.icon}</span>
                        <span class="nav-label">${item.name}</span>
                    </a>
                `).join("")}
            </nav>

            <div class="workspace-profile">
                <div class="profile-card">
                    <div class="profile-avatar">${escapeText(initial)}</div>
                    <div class="profile-details">
                        <h4>${userName}</h4>
                        <p>${escapeText(user.email)}</p>
                    </div>
                </div>

                <button class="logout-button" id="logoutButton">
                    <span class="logout-label">Log out</span>
                </button>
            </div>
        </aside>
    `;

    document.getElementById("logoutButton").addEventListener(
        "click",
        logoutUser
    );
}

async function logoutUser() {
    try {
        await apiRequest("/auth/logout", { method: "POST" });
        window.location.replace("login.html");
    } catch (error) {
        alert(error.message);
    }
}

function escapeText(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

document.addEventListener("DOMContentLoaded", checkAuthentication);
