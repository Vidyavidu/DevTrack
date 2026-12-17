
const API_URL = "http://127.0.0.1:5000/api";

const authForm = document.getElementById("authForm");
const messageBox = document.getElementById("authMessage");
const submitButton = document.getElementById("authButton");

function showMessage(message, type) {
    messageBox.textContent = message;
    messageBox.className = `auth-message ${type}`;
}

authForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const isRegister = authForm.dataset.mode === "register";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const payload = {
        email,
        password
    };

    if (isRegister) {
        payload.username = document.getElementById("username").value.trim();
    }

    submitButton.disabled = true;
    submitButton.textContent = "Please wait...";
    showMessage("", "");

    try {
        const response = await fetch(
            `${API_URL}/auth/${isRegister ? "register" : "login"}`,
            {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Something went wrong");
        }

        showMessage(
            isRegister ? "Account created successfully!" : "Login successful!",
            "success"
        );

        setTimeout(() => {
            window.location.href = "index.html";
        }, 700);

    } catch (error) {
        showMessage(error.message, "error");

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = isRegister ? "Create Account" : "Login";
    }
});
