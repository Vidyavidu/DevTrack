
import os
import sqlite3
from datetime import date, datetime, timedelta
from functools import wraps

from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_bcrypt import Bcrypt
from flask_login import (
    LoginManager,
    UserMixin,
    current_user,
    login_user,
    logout_user,
    login_required
)

# --------------------------------------------------
# APP CONFIGURATION
# --------------------------------------------------

app = Flask(__name__)

app.config["SECRET_KEY"] = os.environ.get(
    "DEVTRACK_SECRET_KEY",
    "devtrack-local-development-key-change-before-deployment"
)

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = False  # Enable HTTPS in production

CORS(
    app,
    origins=["http://127.0.0.1:5500", "http://localhost:5500"],
    supports_credentials=True
)

bcrypt = Bcrypt(app)

login_manager = LoginManager()
login_manager.init_app(app)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATABASE = os.path.join(BASE_DIR, "database.db")


# --------------------------------------------------
# DATABASE
# --------------------------------------------------

def get_db_connection():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def create_tables():
    conn = get_db_connection()

    # Users
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Existing tasks table (preserve existing records)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            completed BOOLEAN DEFAULT 0,
            priority TEXT DEFAULT 'Medium',
            due_date TEXT
        )
    """)

    task_columns = [
        row["name"]
        for row in conn.execute("PRAGMA table_info(tasks)").fetchall()
    ]

    if "priority" not in task_columns:
        conn.execute("""
            ALTER TABLE tasks
            ADD COLUMN priority TEXT DEFAULT 'Medium'
        """)

    if "due_date" not in task_columns:
        conn.execute("""
            ALTER TABLE tasks
            ADD COLUMN due_date TEXT
        """)

    if "user_id" not in task_columns:
        conn.execute("""
            ALTER TABLE tasks
            ADD COLUMN user_id INTEGER REFERENCES users(id)
        """)

    # Projects
    conn.execute("""
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            status TEXT DEFAULT 'In Progress',
            last_left_off TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    # Project milestones
    conn.execute("""
        CREATE TABLE IF NOT EXISTS milestones (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            completed INTEGER DEFAULT 0,
            position INTEGER DEFAULT 0,
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    # Learning tracks
    conn.execute("""
        CREATE TABLE IF NOT EXISTS learning_tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            status TEXT DEFAULT 'In Progress',
            progress INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    # Session logs
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            category TEXT NOT NULL,
            reference_id INTEGER,
            reference_name TEXT DEFAULT '',
            duration INTEGER NOT NULL,
            notes TEXT DEFAULT '',
            session_date TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    # Learning journal
    conn.execute("""
        CREATE TABLE IF NOT EXISTS journal_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            content TEXT DEFAULT '',
            entry_date TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    # Daily plans
    conn.execute("""
        CREATE TABLE IF NOT EXISTS daily_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            plan_date TEXT NOT NULL,
            project_goal TEXT DEFAULT '',
            learning_goal TEXT DEFAULT '',
            UNIQUE(user_id, plan_date),
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
    """)

    conn.commit()
    conn.close()


# --------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------

class User(UserMixin):
    def __init__(self, user_id, username, email):
        self.id = user_id
        self.username = username
        self.email = email


@login_manager.user_loader
def load_user(user_id):
    conn = get_db_connection()

    user = conn.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,)
    ).fetchone()

    conn.close()

    if user:
        return User(user["id"], user["username"], user["email"])

    return None


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "Welcome to DevTrack API!",
        "status": "Backend is running"
    })


@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}

    username = data.get("username", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not username or not email or not password:
        return jsonify({"error": "All fields are required"}), 400

    if len(username) > 50:
        return jsonify({"error": "Username is too long"}), 400

    if len(email) > 254 or "@" not in email:
        return jsonify({"error": "Enter a valid email address"}), 400

    if len(password) < 8:
        return jsonify({
            "error": "Password must contain at least 8 characters"
        }), 400

    hashed_password = bcrypt.generate_password_hash(
        password
    ).decode("utf-8")

    conn = get_db_connection()

    try:
        cursor = conn.execute("""
            INSERT INTO users (username, email, password)
            VALUES (?, ?, ?)
        """, (username, email, hashed_password))

        user_id = cursor.lastrowid

        # Give the first registered user any old unassigned tasks.
        conn.execute("""
            UPDATE tasks
            SET user_id = ?
            WHERE user_id IS NULL
        """, (user_id,))

        conn.commit()

        user = User(user_id, username, email)
        login_user(user)

        return jsonify({
            "message": "Account created successfully",
            "user": {
                "id": user_id,
                "username": username,
                "email": email
            }
        }), 201

    except sqlite3.IntegrityError:
        conn.rollback()
        return jsonify({"error": "Email is already registered"}), 409

    finally:
        conn.close()


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    conn = get_db_connection()

    user = conn.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    ).fetchone()

    conn.close()

    if not user or not bcrypt.check_password_hash(
        user["password"], password
    ):
        return jsonify({"error": "Invalid email or password"}), 401

    login_user(User(user["id"], user["username"], user["email"]))

    return jsonify({
        "message": "Login successful",
        "user": {
            "id": user["id"],
            "username": user["username"],
            "email": user["email"]
        }
    })


@app.route("/api/auth/me", methods=["GET"])
@login_required
def get_current_user():
    return jsonify({
        "id": current_user.id,
        "username": current_user.username,
        "email": current_user.email
    })


@app.route("/api/auth/logout", methods=["POST"])
@login_required
def logout():
    logout_user()
    return jsonify({"message": "Logged out successfully"})


# --------------------------------------------------
# TASKS
# --------------------------------------------------

@app.route("/api/tasks", methods=["GET"])
@login_required
def get_tasks():
    conn = get_db_connection()

    tasks = conn.execute("""
        SELECT * FROM tasks
        WHERE user_id = ?
        ORDER BY id DESC
    """, (current_user.id,)).fetchall()

    conn.close()

    return jsonify([dict(task) for task in tasks])


@app.route("/api/tasks", methods=["POST"])
@login_required
def add_task():
    data = request.get_json(silent=True) or {}

    name = data.get("name", "")
    priority = data.get("priority", "Medium")
    due_date = data.get("due_date")

    if not isinstance(name, str) or not name.strip():
        return jsonify({"error": "Task name is required"}), 400

    if priority not in ["High", "Medium", "Low"]:
        return jsonify({"error": "Invalid priority"}), 400

    if due_date:
        try:
            date.fromisoformat(due_date)
        except (ValueError, TypeError):
            return jsonify({"error": "Invalid due date"}), 400

    conn = get_db_connection()

    cursor = conn.execute("""
        INSERT INTO tasks (name, priority, due_date, user_id)
        VALUES (?, ?, ?, ?)
    """, (name.strip(), priority, due_date, current_user.id))

    conn.commit()
    task_id = cursor.lastrowid
    conn.close()

    return jsonify({
        "message": "Task added successfully",
        "id": task_id
    }), 201


@app.route("/api/tasks/<int:task_id>", methods=["PUT"])
@login_required
def update_task(task_id):
    data = request.get_json(silent=True) or {}

    allowed_fields = {
        "name", "completed", "priority", "due_date"
    }

    if not data or not set(data.keys()).issubset(allowed_fields):
        return jsonify({"error": "Invalid update data"}), 400

    updates = []
    values = []

    if "name" in data:
        if not isinstance(data["name"], str) or not data["name"].strip():
            return jsonify({"error": "Task name is required"}), 400
        updates.append("name = ?")
        values.append(data["name"].strip())

    if "completed" in data:
        updates.append("completed = ?")
        values.append(1 if data["completed"] else 0)

    if "priority" in data:
        if data["priority"] not in ["High", "Medium", "Low"]:
            return jsonify({"error": "Invalid priority"}), 400
        updates.append("priority = ?")
        values.append(data["priority"])

    if "due_date" in data:
        due_date = data["due_date"]
        if due_date is not None:
            try:
                date.fromisoformat(due_date)
            except (ValueError, TypeError):
                return jsonify({"error": "Invalid due date"}), 400
        updates.append("due_date = ?")
        values.append(due_date)

    conn = get_db_connection()

    values.extend([task_id, current_user.id])

    cursor = conn.execute(
        f"""
        UPDATE tasks
        SET {", ".join(updates)}
        WHERE id = ? AND user_id = ?
        """,
        values
    )

    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        return jsonify({"error": "Task not found"}), 404

    return jsonify({"message": "Task updated successfully"})


@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
@login_required
def delete_task(task_id):
    conn = get_db_connection()

    cursor = conn.execute("""
        DELETE FROM tasks
        WHERE id = ? AND user_id = ?
    """, (task_id, current_user.id))

    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        return jsonify({"error": "Task not found"}), 404

    return jsonify({"message": "Task deleted successfully"})


# --------------------------------------------------
# PROJECTS AND MILESTONES
# --------------------------------------------------

@app.route("/api/projects", methods=["GET", "POST"])
@login_required
def projects():
    conn = get_db_connection()

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        name = data.get("name", "").strip()

        if not name:
            conn.close()
            return jsonify({"error": "Project name is required"}), 400

        cursor = conn.execute("""
            INSERT INTO projects (user_id, name, description, status)
            VALUES (?, ?, ?, ?)
        """, (
            current_user.id,
            name,
            data.get("description", ""),
            data.get("status", "In Progress")
        ))

        conn.commit()
        project_id = cursor.lastrowid
        conn.close()

        return jsonify({
            "message": "Project created",
            "id": project_id
        }), 201

    rows = conn.execute("""
        SELECT * FROM projects
        WHERE user_id = ?
        ORDER BY id DESC
    """, (current_user.id,)).fetchall()

    result = []

    for project in rows:
        item = dict(project)

        milestones = conn.execute("""
            SELECT * FROM milestones
            WHERE project_id = ? AND user_id = ?
            ORDER BY position, id
        """, (project["id"], current_user.id)).fetchall()

        item["milestones"] = [dict(m) for m in milestones]

        total = len(milestones)
        completed = sum(m["completed"] for m in milestones)

        item["progress"] = round(
            completed / total * 100
        ) if total else 0

        result.append(item)

    conn.close()
    return jsonify(result)


@app.route("/api/projects/<int:project_id>", methods=["PUT", "DELETE"])
@login_required
def project_detail(project_id):
    conn = get_db_connection()

    project = conn.execute("""
        SELECT * FROM projects
        WHERE id = ? AND user_id = ?
    """, (project_id, current_user.id)).fetchone()

    if not project:
        conn.close()
        return jsonify({"error": "Project not found"}), 404

    if request.method == "DELETE":
        conn.execute("""
            DELETE FROM projects
            WHERE id = ? AND user_id = ?
        """, (project_id, current_user.id))

        conn.commit()
        conn.close()

        return jsonify({"message": "Project deleted"})

    data = request.get_json(silent=True) or {}

    allowed = {
        "name", "description", "status", "last_left_off"
    }

    if not data or not set(data.keys()).issubset(allowed):
        conn.close()
        return jsonify({"error": "Invalid update data"}), 400

    updates = []
    values = []

    for field in allowed:
        if field in data:
            if field == "name" and (
                not isinstance(data[field], str) or not data[field].strip()
            ):
                conn.close()
                return jsonify({"error": "Project name is required"}), 400

            updates.append(f"{field} = ?")
            values.append(data[field].strip() if isinstance(data[field], str) else data[field])

    values.extend([project_id, current_user.id])

    conn.execute(
        f"UPDATE projects SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
        values
    )

    conn.commit()
    conn.close()

    return jsonify({"message": "Project updated"})


@app.route("/api/projects/<int:project_id>/milestones", methods=["POST"])
@login_required
def add_milestone(project_id):
    data = request.get_json(silent=True) or {}
    name = data.get("name", "").strip()

    if not name:
        return jsonify({"error": "Milestone name is required"}), 400

    conn = get_db_connection()

    project = conn.execute("""
        SELECT id FROM projects
        WHERE id = ? AND user_id = ?
    """, (project_id, current_user.id)).fetchone()

    if not project:
        conn.close()
        return jsonify({"error": "Project not found"}), 404

    cursor = conn.execute("""
        INSERT INTO milestones (project_id, user_id, name, position)
        VALUES (?, ?, ?, ?)
    """, (
        project_id,
        current_user.id,
        name,
        data.get("position", 0)
    ))

    conn.commit()
    milestone_id = cursor.lastrowid
    conn.close()

    return jsonify({
        "message": "Milestone added",
        "id": milestone_id
    }), 201


@app.route("/api/milestones/<int:milestone_id>", methods=["PUT", "DELETE"])
@login_required
def milestone_detail(milestone_id):
    conn = get_db_connection()

    milestone = conn.execute("""
        SELECT * FROM milestones
        WHERE id = ? AND user_id = ?
    """, (milestone_id, current_user.id)).fetchone()

    if not milestone:
        conn.close()
        return jsonify({"error": "Milestone not found"}), 404

    if request.method == "DELETE":
        conn.execute("""
            DELETE FROM milestones
            WHERE id = ? AND user_id = ?
        """, (milestone_id, current_user.id))

        conn.commit()
        conn.close()

        return jsonify({"message": "Milestone deleted"})

    data = request.get_json(silent=True) or {}

    if "completed" in data:
        conn.execute("""
            UPDATE milestones
            SET completed = ?
            WHERE id = ? AND user_id = ?
        """, (
            1 if data["completed"] else 0,
            milestone_id,
            current_user.id
        ))

    if "name" in data:
        name = data["name"]

        if not isinstance(name, str) or not name.strip():
            conn.close()
            return jsonify({"error": "Milestone name is required"}), 400

        conn.execute("""
            UPDATE milestones
            SET name = ?
            WHERE id = ? AND user_id = ?
        """, (name.strip(), milestone_id, current_user.id))

    conn.commit()
    conn.close()

    return jsonify({"message": "Milestone updated"})


# --------------------------------------------------
# LEARNING TRACKS
# --------------------------------------------------

@app.route("/api/learning-tracks", methods=["GET", "POST"])
@login_required
def learning_tracks():
    conn = get_db_connection()

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        name = data.get("name", "").strip()

        if not name:
            conn.close()
            return jsonify({"error": "Track name is required"}), 400

        cursor = conn.execute("""
            INSERT INTO learning_tracks
            (user_id, name, description, status, progress)
            VALUES (?, ?, ?, ?, ?)
        """, (
            current_user.id,
            name,
            data.get("description", ""),
            data.get("status", "In Progress"),
            0
        ))

        conn.commit()
        track_id = cursor.lastrowid
        conn.close()

        return jsonify({
            "message": "Learning track created",
            "id": track_id
        }), 201

    rows = conn.execute("""
        SELECT * FROM learning_tracks
        WHERE user_id = ?
        ORDER BY id DESC
    """, (current_user.id,)).fetchall()

    conn.close()
    return jsonify([dict(row) for row in rows])


@app.route("/api/learning-tracks/<int:track_id>", methods=["PUT", "DELETE"])
@login_required
def learning_track_detail(track_id):
    conn = get_db_connection()

    track = conn.execute("""
        SELECT * FROM learning_tracks
        WHERE id = ? AND user_id = ?
    """, (track_id, current_user.id)).fetchone()

    if not track:
        conn.close()
        return jsonify({"error": "Learning track not found"}), 404

    if request.method == "DELETE":
        conn.execute("""
            DELETE FROM learning_tracks
            WHERE id = ? AND user_id = ?
        """, (track_id, current_user.id))

        conn.commit()
        conn.close()

        return jsonify({"message": "Learning track deleted"})

    data = request.get_json(silent=True) or {}

    allowed = {"name", "description", "status", "progress"}

    if not data or not set(data.keys()).issubset(allowed):
        conn.close()
        return jsonify({"error": "Invalid update data"}), 400

    if "progress" in data:
        if not isinstance(data["progress"], int) or not 0 <= data["progress"] <= 100:
            conn.close()
            return jsonify({"error": "Progress must be between 0 and 100"}), 400

    updates = []
    values = []

    for field, value in data.items():
        updates.append(f"{field} = ?")
        values.append(value.strip() if isinstance(value, str) else value)

    values.extend([track_id, current_user.id])

    conn.execute(
        f"UPDATE learning_tracks SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
        values
    )

    conn.commit()
    conn.close()

    return jsonify({"message": "Learning track updated"})


# --------------------------------------------------
# SESSION LOGGER
# --------------------------------------------------

@app.route("/api/sessions", methods=["GET", "POST"])
@login_required
def sessions():
    conn = get_db_connection()

    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        category = data.get("category")
        duration = data.get("duration")
        session_date = data.get("session_date", date.today().isoformat())

        if category not in ["Building", "Learning"]:
            conn.close()
            return jsonify({"error": "Category must be Building or Learning"}), 400

        if not isinstance(duration, int) or isinstance(duration, bool) or duration <= 0:
            conn.close()
            return jsonify({"error": "Duration must be a positive number of minutes"}), 400

        try:
            date.fromisoformat(session_date)
        except (ValueError, TypeError):
            conn.close()
            return jsonify({"error": "Invalid session date"}), 400

        cursor = conn.execute("""
            INSERT INTO sessions
            (user_id, category, reference_id, reference_name,
             duration, notes, session_date)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            current_user.id,
            category,
            data.get("reference_id"),
            data.get("reference_name", ""),
            duration,
            data.get("notes", ""),
            session_date
        ))

        conn.commit()
        session_id = cursor.lastrowid
        conn.close()

        return jsonify({
            "message": "Session logged successfully",
            "id": session_id
        }), 201

    rows = conn.execute("""
        SELECT * FROM sessions
        WHERE user_id = ?
        ORDER BY session_date DESC, id DESC
    """, (current_user.id,)).fetchall()

    conn.close()
    return jsonify([dict(row) for row in rows])


@app.route("/api/sessions/<int:session_id>", methods=["DELETE"])
@login_required
def delete_session(session_id):
    conn = get_db_connection()

    cursor = conn.execute("""
        DELETE FROM sessions
        WHERE id = ? AND user_id = ?
    """, (session_id, current_user.id))

    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        return jsonify({"error": "Session not found"}), 404

    return jsonify({"message": "Session deleted"})


# --------------------------------------------------
# LEARNING JOURNAL
# --------------------------------------------------

@app.route("/api/journal", methods=["GET", "POST"])
@login_required
def journal():
    conn = get_db_connection()

    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        title = data.get("title", "").strip()
        content = data.get("content", "")
        entry_date = data.get("entry_date", date.today().isoformat())

        if not title:
            conn.close()
            return jsonify({"error": "Journal title is required"}), 400

        try:
            date.fromisoformat(entry_date)
        except (ValueError, TypeError):
            conn.close()
            return jsonify({"error": "Invalid journal date"}), 400

        cursor = conn.execute("""
            INSERT INTO journal_entries
            (user_id, title, content, entry_date)
            VALUES (?, ?, ?, ?)
        """, (current_user.id, title, content, entry_date))

        conn.commit()
        entry_id = cursor.lastrowid
        conn.close()

        return jsonify({
            "message": "Journal entry saved",
            "id": entry_id
        }), 201

    rows = conn.execute("""
        SELECT * FROM journal_entries
        WHERE user_id = ?
        ORDER BY entry_date DESC, id DESC
    """, (current_user.id,)).fetchall()

    conn.close()
    return jsonify([dict(row) for row in rows])


@app.route("/api/journal/<int:entry_id>", methods=["PUT", "DELETE"])
@login_required
def journal_detail(entry_id):
    conn = get_db_connection()

    entry = conn.execute("""
        SELECT * FROM journal_entries
        WHERE id = ? AND user_id = ?
    """, (entry_id, current_user.id)).fetchone()

    if not entry:
        conn.close()
        return jsonify({"error": "Journal entry not found"}), 404

    if request.method == "DELETE":
        conn.execute("""
            DELETE FROM journal_entries
            WHERE id = ? AND user_id = ?
        """, (entry_id, current_user.id))

        conn.commit()
        conn.close()

        return jsonify({"message": "Journal entry deleted"})

    data = request.get_json(silent=True) or {}

    allowed = {"title", "content", "entry_date"}

    if not data or not set(data.keys()).issubset(allowed):
        conn.close()
        return jsonify({"error": "Invalid update data"}), 400

    if "title" in data and (
        not isinstance(data["title"], str) or not data["title"].strip()
    ):
        conn.close()
        return jsonify({"error": "Journal title is required"}), 400

    if "entry_date" in data:
        try:
            date.fromisoformat(data["entry_date"])
        except (ValueError, TypeError):
            conn.close()
            return jsonify({"error": "Invalid journal date"}), 400

    updates = []
    values = []

    for field, value in data.items():
        updates.append(f"{field} = ?")
        values.append(value.strip() if isinstance(value, str) else value)

    values.extend([entry_id, current_user.id])

    conn.execute(
        f"UPDATE journal_entries SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
        values
    )

    conn.commit()
    conn.close()

    return jsonify({"message": "Journal entry updated"})


# --------------------------------------------------
# TODAY'S PLAN
# --------------------------------------------------

@app.route("/api/daily-plan", methods=["GET", "POST"])
@login_required
def daily_plan():
    conn = get_db_connection()

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        plan_date = data.get("plan_date", date.today().isoformat())

        try:
            date.fromisoformat(plan_date)
        except (ValueError, TypeError):
            conn.close()
            return jsonify({"error": "Invalid plan date"}), 400

        project_goal = data.get("project_goal", "")
        learning_goal = data.get("learning_goal", "")

        conn.execute("""
            INSERT INTO daily_plans
            (user_id, plan_date, project_goal, learning_goal)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, plan_date)
            DO UPDATE SET
                project_goal = excluded.project_goal,
                learning_goal = excluded.learning_goal
        """, (
            current_user.id,
            plan_date,
            project_goal,
            learning_goal
        ))

        conn.commit()
        conn.close()

        return jsonify({"message": "Daily plan saved"})

    plan_date = request.args.get("date", date.today().isoformat())

    try:
        date.fromisoformat(plan_date)
    except (ValueError, TypeError):
        conn.close()
        return jsonify({"error": "Invalid plan date"}), 400

    row = conn.execute("""
        SELECT * FROM daily_plans
        WHERE user_id = ? AND plan_date = ?
    """, (current_user.id, plan_date)).fetchone()

    conn.close()

    return jsonify(dict(row) if row else {
        "plan_date": plan_date,
        "project_goal": "",
        "learning_goal": ""
    })


# --------------------------------------------------
# DASHBOARD AND ANALYTICS
# --------------------------------------------------

@app.route("/api/dashboard", methods=["GET"])
@login_required
def dashboard():
    conn = get_db_connection()
    user_id = current_user.id

    today = date.today()
    today_string = today.isoformat()

    # Task statistics
    task_stats = conn.execute("""
        SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END), 0) AS completed
        FROM tasks
        WHERE user_id = ?
    """, (user_id,)).fetchone()

    total_tasks = task_stats["total"]
    completed_tasks = task_stats["completed"]
    pending_tasks = total_tasks - completed_tasks

    completion_rate = round(
        completed_tasks / total_tasks * 100
    ) if total_tasks else 0

    # Project and learning track counts
    total_projects = conn.execute("""
        SELECT COUNT(*) FROM projects WHERE user_id = ?
    """, (user_id,)).fetchone()[0]

    total_tracks = conn.execute("""
        SELECT COUNT(*) FROM learning_tracks WHERE user_id = ?
    """, (user_id,)).fetchone()[0]

    # Total session time and today's time
    session_stats = conn.execute("""
        SELECT
            COALESCE(SUM(duration), 0) AS total_minutes,
            COALESCE(SUM(
                CASE WHEN session_date = ? THEN duration ELSE 0 END
            ), 0) AS today_minutes
        FROM sessions
        WHERE user_id = ?
    """, (today_string, user_id)).fetchone()

    total_minutes = session_stats["total_minutes"]
    today_minutes = session_stats["today_minutes"]

    # Points: 10 per completed task, 5 per 30 minutes,
    # and 5 per journal entry.
    journal_count = conn.execute("""
        SELECT COUNT(*) FROM journal_entries WHERE user_id = ?
    """, (user_id,)).fetchone()[0]

    points = (
        completed_tasks * 10
        + (total_minutes // 30) * 5
        + journal_count * 5
    )

    # Streak activity: journal entry or a Building session
    # of at least 30 minutes on a given day.
    journal_dates = conn.execute("""
        SELECT DISTINCT entry_date AS activity_date
        FROM journal_entries
        WHERE user_id = ? AND entry_date <= ?
    """, (user_id, today_string)).fetchall()

    building_dates = conn.execute("""
        SELECT DISTINCT session_date AS activity_date
        FROM sessions
        WHERE user_id = ?
          AND category = 'Building'
          AND duration >= 30
          AND session_date <= ?
    """, (user_id, today_string)).fetchall()

    active_dates = {
        row["activity_date"] for row in journal_dates
    } | {
        row["activity_date"] for row in building_dates
    }

    # If there is no activity today, allow yesterday's streak
    # to remain visible until the user becomes active today.
    check_day = today if today_string in active_dates else today - timedelta(days=1)

    streak = 0
    while check_day.isoformat() in active_dates:
        streak += 1
        check_day -= timedelta(days=1)

    # Last seven days of Building and Learning activity
    start_day = today - timedelta(days=6)

    weekly_rows = conn.execute("""
        SELECT
            session_date,
            category,
            COALESCE(SUM(duration), 0) AS minutes
        FROM sessions
        WHERE user_id = ?
          AND session_date BETWEEN ? AND ?
        GROUP BY session_date, category
    """, (
        user_id,
        start_day.isoformat(),
        today_string
    )).fetchall()

    weekly_totals = {}

    for row in weekly_rows:
        day = row["session_date"]

        if day not in weekly_totals:
            weekly_totals[day] = {
                "building": 0,
                "learning": 0
            }

        if row["category"] == "Building":
            weekly_totals[day]["building"] += row["minutes"]

        elif row["category"] == "Learning":
            weekly_totals[day]["learning"] += row["minutes"]

    weekly_activity = []

    for offset in range(7):
        current_day = start_day + timedelta(days=offset)
        day_string = current_day.isoformat()

        values = weekly_totals.get(day_string, {
            "building": 0,
            "learning": 0
        })

        weekly_activity.append({
            "date": day_string,
            "label": current_day.strftime("%a"),
            "building": round(values["building"] / 60, 2),
            "learning": round(values["learning"] / 60, 2)
        })

    conn.close()

    return jsonify({
        "total_tasks": total_tasks,
        "completed_tasks": completed_tasks,
        "pending_tasks": pending_tasks,
        "completion_rate": completion_rate,
        "total_projects": total_projects,
        "total_learning_tracks": total_tracks,
        "today_minutes": today_minutes,
        "total_minutes": total_minutes,
        "streak": streak,
        "points": points,
        "weekly_activity": weekly_activity
    })

@app.route("/api/analytics", methods=["GET"])
@login_required
def analytics():
    from calendar import monthrange

    conn = get_db_connection()
    user_id = current_user.id

    # Read selected analytics period
    period = request.args.get("period", "monthly").lower()

    try:
        if period == "daily":
            selected_date = date.fromisoformat(
                request.args.get("date", date.today().isoformat())
            )

            start_date = selected_date
            end_date = selected_date
            period_label = selected_date.strftime("%d %B %Y")

        elif period == "monthly":
            selected_month = request.args.get(
                "month", date.today().strftime("%Y-%m")
            )

            year, month = map(int, selected_month.split("-"))

            if not 1 <= month <= 12:
                raise ValueError("Invalid month")

            start_date = date(year, month, 1)
            end_date = date(year, month, monthrange(year, month)[1])

            period_label = start_date.strftime("%B %Y")

        elif period == "yearly":
            year = int(request.args.get("year", date.today().year))

            if not 2000 <= year <= 2100:
                raise ValueError("Invalid year")

            start_date = date(year, 1, 1)
            end_date = date(year, 12, 31)

            period_label = str(year)

        else:
            conn.close()
            return jsonify({"error": "Invalid analytics period"}), 400

    except (ValueError, TypeError):
        conn.close()
        return jsonify({"error": "Invalid date, month or year"}), 400

    start = start_date.isoformat()
    end = end_date.isoformat()

    # Get building and learning time
    rows = conn.execute("""
        SELECT session_date, category,
               SUM(duration) AS minutes
        FROM sessions
        WHERE user_id = ?
        AND session_date BETWEEN ? AND ?
        GROUP BY session_date, category
        ORDER BY session_date
    """, (user_id, start, end)).fetchall()

    daily = {}

    for row in rows:
        day = row["session_date"]

        if day not in daily:
            daily[day] = {
                "Building": 0,
                "Learning": 0
            }

        if row["category"] in ("Building", "Learning"):
            daily[day][row["category"]] = row["minutes"]

    build_total = sum(
        values["Building"] for values in daily.values()
    )

    learn_total = sum(
        values["Learning"] for values in daily.values()
    )

    # Project-wise time breakdown
    projects = conn.execute("""
        SELECT p.id, p.name,
               COALESCE(SUM(s.duration), 0) AS minutes
        FROM projects p
        LEFT JOIN sessions s
            ON s.reference_id = p.id
            AND s.category = 'Building'
            AND s.user_id = p.user_id
            AND s.session_date BETWEEN ? AND ?
        WHERE p.user_id = ?
        GROUP BY p.id, p.name
        ORDER BY minutes DESC
    """, (start, end, user_id)).fetchall()

    # Find journal activity dates
    journal_dates = conn.execute("""
        SELECT DISTINCT entry_date AS activity_date
        FROM journal_entries
        WHERE user_id = ?
        AND entry_date BETWEEN ? AND ?
    """, (user_id, start, end)).fetchall()

    # Find building sessions of at least 30 minutes
    build_dates = conn.execute("""
        SELECT DISTINCT session_date AS activity_date
        FROM sessions
        WHERE user_id = ?
        AND category = 'Building'
        AND duration >= 30
        AND session_date BETWEEN ? AND ?
    """, (user_id, start, end)).fetchall()

    activity_dates = {
        row["activity_date"] for row in journal_dates
    } | {
        row["activity_date"] for row in build_dates
    }

    # Daily, monthly or yearly chart buckets
    chart_data = []

    if period in ("daily", "monthly"):
        current_day = start_date

        while current_day <= end_date:
            day = current_day.isoformat()
            values = daily.get(day, {
                "Building": 0,
                "Learning": 0
            })

            chart_data.append({
                "date": day,
                "building": values["Building"],
                "learning": values["Learning"],
                "active": day in activity_dates
            })

            current_day += timedelta(days=1)

    else:
        for month in range(1, 13):
            month_days = [
                day for day in daily
                if day.startswith(f"{year}-{month:02d}")
            ]

            chart_data.append({
                "date": date(year, month, 1).strftime("%b"),
                "building": sum(
                    daily[day]["Building"] for day in month_days
                ),
                "learning": sum(
                    daily[day]["Learning"] for day in month_days
                ),
                "active_days": sum(
                    1 for day in activity_dates
                    if day.startswith(f"{year}-{month:02d}")
                )
            })

    # Calculate overall current streak
    today = date.today()

    recent_journal = conn.execute("""
        SELECT DISTINCT entry_date AS activity_date
        FROM journal_entries
        WHERE user_id = ? AND entry_date <= ?
    """, (user_id, today.isoformat())).fetchall()

    recent_building = conn.execute("""
        SELECT DISTINCT session_date AS activity_date
        FROM sessions
        WHERE user_id = ?
        AND category = 'Building'
        AND duration >= 30
        AND session_date <= ?
    """, (user_id, today.isoformat())).fetchall()

    all_activity_dates = {
        row["activity_date"] for row in recent_journal
    } | {
        row["activity_date"] for row in recent_building
    }

    streak = 0
    check_day = today

    while check_day.isoformat() in all_activity_dates:
        streak += 1
        check_day -= timedelta(days=1)

    # Calculate summary
    total_minutes = build_total + learn_total

    result = {
        "period": period,
        "period_label": period_label,

        "start_date": start,
        "end_date": end,

        "total_minutes": total_minutes,
        "build_minutes": build_total,
        "learning_minutes": learn_total,

        "active_days": len(activity_dates),
        "streak": streak,

        "daily_activity": chart_data,

        "project_momentum": [
            {
                "project_id": p["id"],
                "name": p["name"],
                "minutes": p["minutes"]
            }
            for p in projects
        ],

        "activity_dates": sorted(activity_dates)
    }

    conn.close()

    return jsonify(result)



# --------------------------------------------------
# ERROR HANDLING
# --------------------------------------------------

@login_manager.unauthorized_handler
def unauthorized():
    return jsonify({"error": "Please log in to continue"}), 401


@app.errorhandler(404)
def not_found(error):
    return jsonify({"error": "Resource not found"}), 404


# --------------------------------------------------
# START SERVER
# --------------------------------------------------

if __name__ == "__main__":
    create_tables()
    app.run(debug=True, port=5000)
