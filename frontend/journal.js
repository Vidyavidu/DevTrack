
const journalForm = document.getElementById("journalForm");
const journalTitle = document.getElementById("journalTitle");
const journalContent = document.getElementById("journalContent");
const journalDate = document.getElementById("journalDate");
const journalSearch = document.getElementById("journalSearch");
const journalList = document.getElementById("journalList");
const journalMessage = document.getElementById("journalMessage");

let journalEntries = [];
let editingEntryId = null;

// Get today's date
function getJournalToday() {
    const today = new Date();

    return [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");
}

// Load journal entries
async function loadJournal() {
    try {
        journalEntries = await apiRequest("/journal");
        renderJournal();
    } catch (error) {
        journalList.innerHTML = `<p>${escapeText(error.message)}</p>`;
    }
}

// Display journal entries
function renderJournal() {
    const searchTerm = journalSearch.value.trim().toLowerCase();

    const filteredEntries = journalEntries.filter(entry => {
        return (
            (entry.title || "").toLowerCase().includes(searchTerm) ||
            (entry.content || "").toLowerCase().includes(searchTerm) ||
            (entry.entry_date || "").toLowerCase().includes(searchTerm)
        );
    });

    if (!filteredEntries.length) {
        journalList.innerHTML = `
            <div class="workspace-card">
                <h3>${searchTerm ? "No matching entries" : "No journal entries yet"}</h3>
                <p>${searchTerm ? "Try another search term." : "Start recording what you learn today."}</p>
            </div>
        `;
        return;
    }

    journalList.innerHTML = filteredEntries.map(entry => `
        <div class="workspace-card">

            <span class="sidebar-label">
                ${escapeText(entry.entry_date || "")}
            </span>

            <h3>${escapeText(entry.title)}</h3>

            <p style="white-space:pre-wrap;">
                ${escapeText(entry.content)}
            </p>

            <div style="display:flex; gap:10px; margin-top:18px; flex-wrap:wrap;">

                <button
                    data-action="edit-entry"
                    data-id="${entry.id}">
                    Edit
                </button>

                <button
                    data-action="delete-entry"
                    data-id="${entry.id}">
                    Delete
                </button>

            </div>

        </div>
    `).join("");
}

// Search entries
journalSearch.addEventListener("input", renderJournal);

// Reset form after editing or saving
function resetJournalForm() {
    journalForm.reset();
    journalDate.value = getJournalToday();
    editingEntryId = null;

    journalForm.querySelector('button[type="submit"]').textContent =
        "+ Save Journal Entry";
}

// Create or update an entry
journalForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = journalTitle.value.trim();
    const content = journalContent.value.trim();
    const entryDate = journalDate.value;

    if (!title || !content || !entryDate) {
        journalMessage.textContent = "Please complete all fields.";
        return;
    }

    const payload = {
        title,
        content,
        entry_date: entryDate
    };

    try {
        if (editingEntryId !== null) {
            await apiRequest(`/journal/${editingEntryId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });

            journalMessage.textContent = "Journal entry updated!";
        } else {
            await apiRequest("/journal", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            journalMessage.textContent = "Journal entry saved!";
        }

        resetJournalForm();
        await loadJournal();

    } catch (error) {
        journalMessage.textContent = error.message;
    }
});

// Edit and delete entries
journalList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    const entry = journalEntries.find(
        item => String(item.id) === String(id)
    );

    if (!entry) return;

    try {
        if (action === "edit-entry") {
            editingEntryId = entry.id;

            journalTitle.value = entry.title || "";
            journalContent.value = entry.content || "";
            journalDate.value = entry.entry_date || getJournalToday();

            journalForm.querySelector('button[type="submit"]').textContent =
                "Update Journal Entry";

            journalMessage.textContent = "Editing journal entry.";

            journalForm.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }

        if (action === "delete-entry") {
            if (!confirm("Are you sure you want to delete this journal entry?")) {
                return;
            }

            await apiRequest(`/journal/${id}`, {
                method: "DELETE"
            });

            journalMessage.textContent = "Journal entry deleted.";

            if (String(editingEntryId) === String(id)) {
                resetJournalForm();
            }

            await loadJournal();
        }

    } catch (error) {
        alert(error.message);
    }
});

// Initialize
document.addEventListener("DOMContentLoaded", () => {
    journalDate.value = getJournalToday();
    loadJournal();
});
