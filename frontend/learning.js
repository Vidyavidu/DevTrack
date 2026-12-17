
const learningList = document.getElementById("learningList");
const learningForm = document.getElementById("learningForm");
const learningMessage = document.getElementById("learningMessage");

// Load learning tracks
async function loadLearningTracks() {
    try {
        const tracks = await apiRequest("/learning-tracks");
        renderLearningTracks(tracks);
    } catch (error) {
        learningList.innerHTML = `<p>${escapeText(error.message)}</p>`;
    }
}

// Display learning tracks
function renderLearningTracks(tracks) {
    if (!tracks.length) {
        learningList.innerHTML = `
            <div class="workspace-card">
                <h3>No learning tracks yet</h3>
                <p>Add your first learning track to get started.</p>
            </div>
        `;
        return;
    }

    learningList.innerHTML = tracks.map(track => {
        const progress = Math.min(100, Math.max(0, Number(track.progress) || 0));

        return `
            <div class="workspace-card">

                <h3>${escapeText(track.name)}</h3>

                <p>${escapeText(track.description || "No description added.")}</p>

                <div style="margin-top:20px;">
                    <div style="display:flex; justify-content:space-between;">
                        <strong>Learning Progress</strong>
                        <strong id="progress-value-${track.id}">${progress}%</strong>
                    </div>

                    <div style="height:9px; background:#070706; border-radius:10px; margin-top:9px; overflow:hidden;">
                        <div style="width:${progress}%; height:100%; background:#CDAD69; border-radius:10px;"></div>
                    </div>
                </div>

                <label style="display:block; margin-top:20px;">
                    Update Progress
                </label>

                <input
                    type="range"
                    min="0"
                    max="100"
                    value="${progress}"
                    class="track-progress"
                    data-id="${track.id}"
                    style="width:100%; accent-color:#CDAD69;"
                >

                <div style="display:flex; gap:10px; margin-top:18px; flex-wrap:wrap;">

                    <button
                        class="primary-button"
                        data-action="save-progress"
                        data-id="${track.id}">
                        Save Progress
                    </button>

                    <button
                        data-action="edit-track"
                        data-id="${track.id}">
                        Edit Details
                    </button>

                    <button
                        data-action="delete-track"
                        data-id="${track.id}">
                        Delete
                    </button>

                </div>

            </div>
        `;
    }).join("");
}

// Add a learning track
learningForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = document.getElementById("trackName").value.trim();
    const description = document.getElementById("trackDescription").value.trim();

    try {
        await apiRequest("/learning-tracks", {
            method: "POST",
            body: JSON.stringify({
                name,
                description,
                progress: 0
            })
        });

        learningMessage.textContent = "Learning track added successfully!";
        learningForm.reset();

        await loadLearningTracks();

    } catch (error) {
        learningMessage.textContent = error.message;
    }
});

// Show live progress percentage while moving the slider
learningList.addEventListener("input", (event) => {
    if (!event.target.matches(".track-progress")) return;

    const id = event.target.dataset.id;
    const value = event.target.value;

    const percentage = document.getElementById(`progress-value-${id}`);

    if (percentage) {
        percentage.textContent = `${value}%`;
    }
});

// Handle track actions
learningList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    try {
        if (action === "save-progress") {
            const slider = learningList.querySelector(
                `.track-progress[data-id="${id}"]`
            );

            await apiRequest(`/learning-tracks/${id}`, {
                method: "PUT",
                body: JSON.stringify({
                    progress: Number(slider.value)
                })
            });

            learningMessage.textContent = "Progress updated successfully!";
        }

        if (action === "edit-track") {
            const tracks = await apiRequest("/learning-tracks");
            const track = tracks.find(item => String(item.id) === String(id));

            if (!track) return;

            const name = prompt("Enter learning track name:", track.name);
            if (name === null) return;

            if (!name.trim()) {
                alert("Track name cannot be empty.");
                return;
            }

            const description = prompt(
                "Enter track description:",
                track.description || ""
            );

            if (description === null) return;

            await apiRequest(`/learning-tracks/${id}`, {
                method: "PUT",
                body: JSON.stringify({
                    name: name.trim(),
                    description: description.trim()
                })
            });

            learningMessage.textContent = "Track details updated!";
        }

        if (action === "delete-track") {
            if (!confirm("Are you sure you want to delete this learning track?")) {
                return;
            }

            await apiRequest(`/learning-tracks/${id}`, {
                method: "DELETE"
            });

            learningMessage.textContent = "Learning track deleted.";
        }

        await loadLearningTracks();

    } catch (error) {
        alert(error.message);
    }
});

// Start
document.addEventListener("DOMContentLoaded", loadLearningTracks);
