
const sessionForm = document.getElementById("sessionForm");
const sessionCategory = document.getElementById("sessionCategory");
const sessionReference = document.getElementById("sessionReference");
const sessionDuration = document.getElementById("sessionDuration");
const sessionDate = document.getElementById("sessionDate");
const sessionNotes = document.getElementById("sessionNotes");
const sessionsList = document.getElementById("sessionsList");
const sessionMessage = document.getElementById("sessionMessage");

let projects = [];
let learningTracks = [];

// Get today's date in local time
function getSessionToday() {
    const today = new Date();

    return [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");
}

// Load projects and learning tracks
async function loadSessionReferences() {
    try {
        const [projectData, trackData] = await Promise.all([
            apiRequest("/projects"),
            apiRequest("/learning-tracks")
        ]);

        projects = projectData;
        learningTracks = trackData;

        updateReferenceOptions();
    } catch (error) {
        sessionReference.innerHTML = `
            <option value="">Unable to load options</option>
        `;
        sessionMessage.textContent = error.message;
    }
}

// Update dropdown based on session category
function updateReferenceOptions() {
    const isBuilding = sessionCategory.value === "Building";

    const items = isBuilding ? projects : learningTracks;

    sessionReference.innerHTML = `
        <option value="">Select ${isBuilding ? "a project" : "a learning track"}</option>
        ${items.map(item => `
            <option value="${item.id}">
                ${escapeText(item.name)}
            </option>
        `).join("")}
    `;

    if (!items.length) {
        sessionReference.innerHTML = `
            <option value="">No ${isBuilding ? "projects" : "learning tracks"} available</option>
        `;
    }
}

// Change options when category changes
sessionCategory.addEventListener("change", updateReferenceOptions);

// Load session history
async function loadSessions() {
    try {
        const sessions = await apiRequest("/sessions");
        renderSessions(sessions);
    } catch (error) {
        sessionsList.innerHTML = `<p>${escapeText(error.message)}</p>`;
    }
}

// Display session history
function renderSessions(sessions) {
    if (!sessions.length) {
        sessionsList.innerHTML = `
            <div class="workspace-card">
                <h3>No sessions recorded yet</h3>
                <p>Log your first building or learning session above.</p>
            </div>
        `;
        return;
    }

    const totalMinutes = sessions.reduce(
        (total, session) => total + Number(session.duration || 0),
        0
    );

    sessionsList.innerHTML = `
        <div class="workspace-card">
            <h3>Total Tracked Time</h3>
            <h2>${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m</h2>
            <p>Across ${sessions.length} recorded sessions.</p>
        </div>

        ${sessions.map(session => `
            <div class="workspace-card">

                <div style="display:flex; justify-content:space-between; gap:12px; align-items:flex-start;">
                    <div>
                        <span class="sidebar-label">
                            ${session.category === "Building" ? "BUILDING" : "LEARNING"}
                        </span>

                        <h3>${escapeText(session.reference_name || "General Session")}</h3>

                        <p>${escapeText(session.notes || "No session notes added.")}</p>
                    </div>

                    <button
                        data-action="delete-session"
                        data-id="${session.id}">
                        Delete
                    </button>
                </div>

                <div style="display:flex; gap:20px; flex-wrap:wrap; margin-top:15px;">
                    <span>⏱ ${Number(session.duration)} minutes</span>
                    <span>📅 ${escapeText(session.session_date || "")}</span>
                </div>

            </div>
        `).join("")}
    `;
}

// Save a session
sessionForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const category = sessionCategory.value;
    const selectedId = sessionReference.value;

    const selectedItems = category === "Building" ? projects : learningTracks;

    const selectedItem = selectedItems.find(
        item => String(item.id) === String(selectedId)
    );

    if (!selectedItem) {
        sessionMessage.textContent = "Please select a valid project or learning track.";
        return;
    }

    const duration = Number(sessionDuration.value);

    if (!Number.isInteger(duration) || duration < 1) {
        sessionMessage.textContent = "Enter a valid duration in minutes.";
        return;
    }

    try {
        await apiRequest("/sessions", {
            method: "POST",
            body: JSON.stringify({
                category,
                reference_id: Number(selectedItem.id),
                reference_name: selectedItem.name,
                duration,
                session_date: sessionDate.value,
                notes: sessionNotes.value.trim()
            })
        });

        sessionMessage.textContent = "Session saved successfully!";

        sessionDuration.value = "";
        sessionNotes.value = "";

        await loadSessions();

    } catch (error) {
        sessionMessage.textContent = error.message;
    }
});

// Delete a session
sessionsList.addEventListener("click", async (event) => {
    const button = event.target.closest('[data-action="delete-session"]');

    if (!button) return;

    if (!confirm("Are you sure you want to delete this session?")) {
        return;
    }

    try {
        await apiRequest(`/sessions/${button.dataset.id}`, {
            method: "DELETE"
        });

        sessionMessage.textContent = "Session deleted successfully!";

        await loadSessions();

    } catch (error) {
        alert(error.message);
    }
});

// Initialize
document.addEventListener("DOMContentLoaded", () => {
    sessionDate.value = getSessionToday();

    loadSessionReferences();
    loadSessions();
});
