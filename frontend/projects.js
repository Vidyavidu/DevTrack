
const projectsList = document.getElementById("projectsList");
const projectForm = document.getElementById("projectForm");
const projectMessage = document.getElementById("projectMessage");

// Load all projects
async function loadProjects() {
    try {
        const projects = await apiRequest("/projects");

        if (!projects.length) {
            projectsList.innerHTML = `
                <div class="workspace-card">
                    <h3>No projects yet</h3>
                    <p>Create your first project above to get started.</p>
                </div>
            `;
            return;
        }

        renderProjects(projects);
    } catch (error) {
        projectsList.innerHTML = `<p>${escapeText(error.message)}</p>`;
    }
}

// Display project cards
function renderProjects(projects) {
    projectsList.innerHTML = projects.map(project => {
        const milestones = project.milestones || [];
        const completedCount = milestones.filter(m => Number(m.completed) === 1).length;
        const progress = milestones.length
            ? Math.round((completedCount / milestones.length) * 100)
            : 0;

        return `
            <div class="workspace-card project-card">

                <div style="display:flex; justify-content:space-between; gap:10px;">
                    <div>
                        <h3>${escapeText(project.name)}</h3>
                        <p>${escapeText(project.description || "No description added.")}</p>
                    </div>

                    <button class="project-delete"
                        data-action="delete-project"
                        data-id="${project.id}">
                        Delete
                    </button>
                </div>

                <label style="display:block; margin-top:18px;">Project status</label>

                <select class="project-status"
                    data-action="update-status"
                    data-id="${project.id}">
                    <option value="Planning" ${project.status === "Planning" ? "selected" : ""}>Planning</option>
                    <option value="In Progress" ${project.status === "In Progress" ? "selected" : ""}>In Progress</option>
                    <option value="Completed" ${project.status === "Completed" ? "selected" : ""}>Completed</option>
                </select>

                <div style="margin-top:18px;">
                    <div style="display:flex; justify-content:space-between;">
                        <strong>Project Progress</strong>
                        <strong>${progress}%</strong>
                    </div>

                    <div style="height:9px; background:#070706; border-radius:10px; margin-top:9px; overflow:hidden;">
                        <div style="width:${progress}%; height:100%; background:#CDAD69; border-radius:10px;"></div>
                    </div>
                </div>

                <h4 style="margin-top:22px;">Milestones</h4>

                <div class="workspace-list">
                    ${milestones.length ? milestones.map(milestone => `
                        <div class="workspace-item">
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
                                <span style="${Number(milestone.completed) === 1 ? "text-decoration:line-through; opacity:.6;" : ""}">
                                    ${escapeText(milestone.name)}
                                </span>

                                <div class="workspace-item-actions">
                                    <button data-action="toggle-milestone"
                                        data-id="${milestone.id}"
                                        data-completed="${milestone.completed}">
                                        ${Number(milestone.completed) === 1 ? "Undo" : "Complete"}
                                    </button>

                                    <button data-action="delete-milestone"
                                        data-id="${milestone.id}">
                                        Delete
                                    </button>
                                </div>
                            </div>
                        </div>
                    `).join("") : "<p>No milestones added yet.</p>"}
                </div>

                <form class="add-milestone-form workspace-form"
                    data-project-id="${project.id}"
                    style="margin-top:18px;">

                    <input type="text"
                        name="milestoneName"
                        placeholder="Add a milestone (e.g. Backend API)"
                        required>

                    <button type="submit" class="primary-button">
                        + Add Milestone
                    </button>
                </form>

                <div style="margin-top:22px;">
                    <h4>Last Left Off</h4>

                    <textarea class="last-left-off"
                        data-project-id="${project.id}"
                        placeholder="Write what you completed and where you need to continue...">${escapeText(project.last_left_off || "")}</textarea>

                    <button class="primary-button"
                        data-action="save-note"
                        data-id="${project.id}"
                        style="margin-top:8px;">
                        Save Progress Note
                    </button>
                </div>

            </div>
        `;
    }).join("");
}

// Create a new project
projectForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = document.getElementById("projectName").value.trim();
    const description = document.getElementById("projectDescription").value.trim();
    const status = document.getElementById("projectStatus").value;

    try {
        await apiRequest("/projects", {
            method: "POST",
            body: JSON.stringify({ name, description, status })
        });

        projectMessage.textContent = "Project created successfully!";
        projectForm.reset();

        await loadProjects();
    } catch (error) {
        projectMessage.textContent = error.message;
    }
});

// Add a milestone
projectsList.addEventListener("submit", async (event) => {
    if (!event.target.matches(".add-milestone-form")) return;

    event.preventDefault();

    const projectId = event.target.dataset.projectId;
    const name = event.target.elements.milestoneName.value.trim();

    if (!name) return;

    try {
        await apiRequest(`/projects/${projectId}/milestones`, {
            method: "POST",
            body: JSON.stringify({ name })
        });

        await loadProjects();
    } catch (error) {
        alert(error.message);
    }
});

// Handle project and milestone actions
projectsList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    try {
        if (action === "delete-project") {
            if (!confirm("Delete this project and its milestones?")) return;

            await apiRequest(`/projects/${id}`, {
                method: "DELETE"
            });
        }

        if (action === "toggle-milestone") {
            const completed = Number(button.dataset.completed) === 1 ? 0 : 1;

            await apiRequest(`/milestones/${id}`, {
                method: "PUT",
                body: JSON.stringify({ completed })
            });
        }

        if (action === "delete-milestone") {
            if (!confirm("Delete this milestone?")) return;

            await apiRequest(`/milestones/${id}`, {
                method: "DELETE"
            });
        }

        if (action === "save-note") {
            const projectId = button.dataset.id;
            const textarea = projectsList.querySelector(
                `.last-left-off[data-project-id="${projectId}"]`
            );

            await apiRequest(`/projects/${projectId}`, {
                method: "PUT",
                body: JSON.stringify({
                    last_left_off: textarea.value.trim()
                })
            });

            projectMessage.textContent = "Progress note saved!";
        }

        await loadProjects();

    } catch (error) {
        alert(error.message);
    }
});

// Update project status
projectsList.addEventListener("change", async (event) => {
    if (!event.target.matches('[data-action="update-status"]')) return;

    const projectId = event.target.dataset.id;
    const status = event.target.value;

    try {
        await apiRequest(`/projects/${projectId}`, {
            method: "PUT",
            body: JSON.stringify({ status })
        });

        await loadProjects();
    } catch (error) {
        alert(error.message);
    }
});

// Start
document.addEventListener("DOMContentLoaded", loadProjects);
