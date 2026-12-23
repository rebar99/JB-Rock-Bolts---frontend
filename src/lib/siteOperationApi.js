const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const getToken = () => localStorage.getItem("auth_token");

function buildUrl(path, params) {
    const clean = params
        ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "all"))
        : {};
    const qs = new URLSearchParams(clean).toString();
    return `${BASE}${path}${qs ? `?${qs}` : ""}`;
}

async function apiReq(path, options = {}, params = null) {
    const token = getToken();
    const res = await fetch(buildUrl(path, params), {
        mode: "cors",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        },
        ...options,
    });
    if (!res.ok) {
        let msg = `Request failed (${res.status})`;
        try {
            const err = await res.json();
            if (err?.detail) msg = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
        } catch { /* ignore */ }
        throw new Error(msg);
    }
    return res.json();
}

export const siteApi = {
    getPermissions: () => apiReq("/api/site-operation/my-permissions"),
    getClients: () => apiReq("/api/site-operation/clients"),
    getProjects: (clientId) => apiReq("/api/site-operation/projects", {}, { client_id: clientId }),

    // Stations
    getStations: (params) => apiReq("/api/site-operation/stations", {}, params),
    createStation: (body) => apiReq("/api/site-operation/stations", { method: "POST", body: JSON.stringify(body) }),
    updateStation: (id, body) => apiReq(`/api/site-operation/stations/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteStation: (id) => apiReq(`/api/site-operation/stations/${id}`, { method: "DELETE" }),

    // Equipment
    getEquipment: (params) => apiReq("/api/site-operation/equipment", {}, params),
    createEquipment: (body) => apiReq("/api/site-operation/equipment", { method: "POST", body: JSON.stringify(body) }),
    updateEquipment: (id, body) => apiReq(`/api/site-operation/equipment/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteEquipment: (id) => apiReq(`/api/site-operation/equipment/${id}`, { method: "DELETE" }),

    // User Assignments
    getSiteUsers: () => apiReq("/api/site-operation/site-users"),
    getUserAssignments: () => apiReq("/api/site-operation/user-assignments"),
    createUserAssignment: (body) => apiReq("/api/site-operation/user-assignments", { method: "POST", body: JSON.stringify(body) }),
    deleteUserAssignment: (id) => apiReq(`/api/site-operation/user-assignments/${id}`, { method: "DELETE" }),

    // Dashboard
    getDashboard: (params) => apiReq("/api/site-operation/dashboard", {}, params),

    // DPR
    getDPRSizes: () => apiReq("/api/site-operation/dpr/sizes"),
    addDPRSize: (name) => apiReq("/api/site-operation/dpr/sizes", { method: "POST", body: JSON.stringify({ name }) }),
    deleteDPRSize: (name) => apiReq(`/api/site-operation/dpr/sizes/${encodeURIComponent(name)}`, { method: "DELETE" }),
    getDPRs: (params) => apiReq("/api/site-operation/dpr", {}, params),
    createDPR: (body) => apiReq("/api/site-operation/dpr", { method: "POST", body: JSON.stringify(body) }),
    updateDPR: (id, body) => apiReq(`/api/site-operation/dpr/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteDPR: (id) => apiReq(`/api/site-operation/dpr/${id}`, { method: "DELETE" }),
    getMonthlyDPR: (params) => apiReq("/api/site-operation/dpr/monthly-report", {}, params),
    downloadMonthlyDPRExcel: async (params) => {
        const token = getToken();
        const res = await fetch(buildUrl("/api/site-operation/dpr/monthly-report/excel", params), {
            mode: "cors",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let msg = `Failed to download Excel report (${res.status})`;
            try {
                const err = await res.json();
                if (err?.detail) msg = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
            } catch { /* ignore */ }
            throw new Error(msg);
        }
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Monthly_DPR_${params.month}_${params.year}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    },

    // Materials
    getMaterials: (statusFilter) => apiReq("/api/site-operation/materials", {}, { status_filter: statusFilter }),
    createMaterial: (body) => apiReq("/api/site-operation/materials", { method: "POST", body: JSON.stringify(body) }),
    updateMaterial: (id, body) => apiReq(`/api/site-operation/materials/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteMaterial: (id) => apiReq(`/api/site-operation/materials/${id}`, { method: "DELETE" }),

    // Upload bill
    uploadBill: async (file) => {
        const token = getToken();
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${BASE}/api/site-operation/upload-bill`, {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: fd,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || "Upload failed");
        }
        return res.json();
    },

    getAvailableStock: (params) => apiReq("/api/site-operation/available-stock", {}, params),

    // Inward
    getInwards: (params) => apiReq("/api/site-operation/inwards", {}, params),
    createInward: (body) => apiReq("/api/site-operation/inwards", { method: "POST", body: JSON.stringify(body) }),
    deleteInward: (id) => apiReq(`/api/site-operation/inwards/${id}`, { method: "DELETE" }),

    // Issue
    getIssues: (params) => apiReq("/api/site-operation/issues", {}, params),
    createIssue: (body) => apiReq("/api/site-operation/issues", { method: "POST", body: JSON.stringify(body) }),
    deleteIssue: (id) => apiReq(`/api/site-operation/issues/${id}`, { method: "DELETE" }),

    // Consumption
    getConsumptions: (params) => apiReq("/api/site-operation/consumptions", {}, params),
    createConsumption: (body) => apiReq("/api/site-operation/consumptions", { method: "POST", body: JSON.stringify(body) }),
    deleteConsumption: (id) => apiReq(`/api/site-operation/consumptions/${id}`, { method: "DELETE" }),

    // Stock Report & Audit
    getStockReport: (params) => apiReq("/api/site-operation/stock-report", {}, params),
    getAuditLogs: () => apiReq("/api/site-operation/audit-logs"),
};
