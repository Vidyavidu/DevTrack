
const analyticsPeriod = document.getElementById("analyticsPeriod");
const analyticsDate = document.getElementById("analyticsDate");
const analyticsMonth = document.getElementById("analyticsMonth");
const analyticsYear = document.getElementById("analyticsYear");

const dailyFilter = document.getElementById("dailyFilter");
const monthlyFilter = document.getElementById("monthlyFilter");
const yearlyFilter = document.getElementById("yearlyFilter");

const buildLearnCanvas = document.getElementById("buildLearnChart");
const trendCanvas = document.getElementById("productivityTrendChart");
const projectCanvas = document.getElementById("projectChart");

let buildLearnChart = null;
let productivityTrendChart = null;
let projectChart = null;

// Local date helpers
function analyticsToday() {
    const now = new Date();

    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0")
    ].join("-");
}

function analyticsMonthNow() {
    return analyticsToday().slice(0, 7);
}

function formatHours(minutes) {
    const value = Number(minutes) || 0;

    return `${Math.floor(value / 60)}h ${value % 60}m`;
}

// Set default filters
function initializeAnalyticsFilters() {
    analyticsDate.value = analyticsToday();
    analyticsMonth.value = analyticsMonthNow();
    analyticsYear.value = new Date().getFullYear();
}

// Show relevant filter
function updateAnalyticsFilters() {
    const period = analyticsPeriod.value;

    dailyFilter.style.display = period === "daily" ? "block" : "none";
    monthlyFilter.style.display = period === "monthly" ? "block" : "none";
    yearlyFilter.style.display = period === "yearly" ? "block" : "none";
}

// Get API URL
function getAnalyticsURL() {
    const period = analyticsPeriod.value;

    if (period === "daily") {
        return `/analytics?period=daily&date=${encodeURIComponent(analyticsDate.value)}`;
    }

    if (period === "monthly") {
        return `/analytics?period=monthly&month=${encodeURIComponent(analyticsMonth.value)}`;
    }

    return `/analytics?period=yearly&year=${encodeURIComponent(analyticsYear.value)}`;
}

// Load analytics
async function loadAnalytics() {
    const message = document.getElementById("analyticsMessage");
    const applyButton = document.getElementById("applyAnalyticsFilter");

    if (
        (analyticsPeriod.value === "daily" && !analyticsDate.value) ||
        (analyticsPeriod.value === "monthly" && !analyticsMonth.value) ||
        (analyticsPeriod.value === "yearly" &&
            !/^\d{4}$/.test(analyticsYear.value))
    ) {
        message.textContent = "Please select a valid analytics period.";
        return;
    }

    message.textContent = "Loading analytics...";
    applyButton.disabled = true;

    try {
        const data = await apiRequest(getAnalyticsURL());

        renderAnalytics(data);

        message.textContent = "";

    } catch (error) {
        message.textContent = error.message;
    } finally {
        applyButton.disabled = false;
    }
}

// Update summary cards
function renderSummary(data) {
    document.getElementById("totalTime").textContent =
        formatHours(data.total_minutes);

    document.getElementById("buildingTime").textContent =
        formatHours(data.build_minutes);

    document.getElementById("learningTime").textContent =
        formatHours(data.learning_minutes);

    document.getElementById("activeDays").textContent =
        data.active_days ?? 0;

    document.getElementById("analyticsPeriodLabel").textContent =
        `${data.period_label} • Current streak: ${data.streak} days`;
}

// Build vs Learn chart
function renderBuildLearnChart(data) {
    if (buildLearnChart) {
        buildLearnChart.destroy();
    }

    buildLearnChart = new Chart(buildLearnCanvas, {
        type: "doughnut",

        data: {
            labels: ["Building", "Learning"],

            datasets: [{
                data: [
                    data.build_minutes,
                    data.learning_minutes
                ],

                backgroundColor: [
                    "#CDAD69",
                    "#89612B"
                ],

                borderColor: "#292C31",
                borderWidth: 3
            }]
        },

        options: {
            responsive: true,
            plugins: {
                legend: {
                    position: "bottom",
                    labels: {
                        color: "#F7F4EC"
                    }
                }
            }
        }
    });
}

// Productivity trend chart
function renderProductivityTrend(data) {
    if (productivityTrendChart) {
        productivityTrendChart.destroy();
    }

    const records = data.daily_activity || [];

    productivityTrendChart = new Chart(trendCanvas, {
        type: "bar",

        data: {
            labels: records.map(item => {
                if (data.period === "yearly") {
                    return item.date;
                }

                return item.date.slice(5);
            }),

            datasets: [
                {
                    label: "Building",
                    data: records.map(item => item.building),
                    backgroundColor: "#CDAD69"
                },
                {
                    label: "Learning",
                    data: records.map(item => item.learning),
                    backgroundColor: "#89612B"
                }
            ]
        },

        options: {
            responsive: true,

            scales: {
                x: {
                    stacked: true,
                    ticks: {
                        color: "#F7F4EC",
                        maxTicksLimit: 15
                    },
                    grid: {
                        color: "rgba(205,173,105,0.08)"
                    }
                },

                y: {
                    stacked: true,
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: "Minutes",
                        color: "#F7F4EC"
                    },
                    ticks: {
                        color: "#F7F4EC"
                    },
                    grid: {
                        color: "rgba(205,173,105,0.08)"
                    }
                }
            },

            plugins: {
                legend: {
                    labels: {
                        color: "#F7F4EC"
                    }
                }
            }
        }
    });
}

// Project-wise chart
function renderProjectChart(data) {
    if (projectChart) {
        projectChart.destroy();
    }

    const projects = (data.project_momentum || [])
        .filter(project => Number(project.minutes) > 0);

    projectChart = new Chart(projectCanvas, {
        type: "bar",

        data: {
            labels: projects.map(project => project.name),

            datasets: [{
                label: "Time spent (minutes)",
                data: projects.map(project => project.minutes),
                backgroundColor: "#AC8B56",
                borderRadius: 6
            }]
        },

        options: {
            indexAxis: "y",
            responsive: true,

            scales: {
                x: {
                    beginAtZero: true,
                    ticks: {
                        color: "#F7F4EC"
                    },
                    grid: {
                        color: "rgba(205,173,105,0.08)"
                    }
                },

                y: {
                    ticks: {
                        color: "#F7F4EC"
                    },
                    grid: {
                        display: false
                    }
                }
            },

            plugins: {
                legend: {
                    labels: {
                        color: "#F7F4EC"
                    }
                }
            }
        }
    });
}

// Consistency calendar
function renderConsistency(data) {
    const container = document.getElementById("consistencyGrid");
    const records = data.daily_activity || [];

    if (data.period === "yearly") {
        container.innerHTML = records.map(record => `
            <div class="workspace-card">
                <h3>${escapeText(record.date)}</h3>
                <p>${record.active_days || 0} active days</p>
            </div>
        `).join("");

        return;
    }

    container.innerHTML = records.map(record => `
        <div class="workspace-card"
             style="text-align:center; padding:12px;">

            <p>${escapeText(record.date.slice(5))}</p>

            <div style="
                width:18px;
                height:18px;
                border-radius:50%;
                margin:10px auto;
                background:${record.active ? "#CDAD69" : "#292C31"};
                border:1px solid #89612B;">
            </div>

            <small>${record.active ? "Active" : "No activity"}</small>

        </div>
    `).join("");
}

// Render everything
function renderAnalytics(data) {
    renderSummary(data);
    renderBuildLearnChart(data);
    renderProductivityTrend(data);
    renderProjectChart(data);
    renderConsistency(data);
}

// Event listeners
analyticsPeriod.addEventListener("change", () => {
    updateAnalyticsFilters();
});

document.getElementById("applyAnalyticsFilter")
    .addEventListener("click", loadAnalytics);

// Initialize
document.addEventListener("DOMContentLoaded", () => {
    initializeAnalyticsFilters();
    updateAnalyticsFilters();
    loadAnalytics();
});
