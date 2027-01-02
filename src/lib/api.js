const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

/**
 * Resolves a file URL for window.open / display.
 * - Absolute URLs (http/https) → returned as-is
 * - Relative paths starting with "/" (e.g. /uploads/file.pdf) → prepend API BASE
 * - Relative paths without "/" → add leading "/" then prepend BASE
 * - null / undefined / empty → ""
 */
export const resolveFileUrl = (url) => {
    if (!url) return "";
    if (/^https?:\/\//.test(url)) return url;
    let cleanPath = url.startsWith("/") ? url : `/${url}`;

    // On production reverse proxies (like Nginx on Hostinger), Nginx only forwards
    // `/api/` requests to the FastAPI backend. Direct requests to `/uploads/...` hit
    // the frontend webroot (dist) which doesn't have the uploaded files, causing
    // a 404 Not Found (nginx) error.
    // Routing `/uploads/...` via `/api/uploads/...` ensures Nginx forwards the
    // file request to FastAPI, where `app.mount("/api/uploads", ...)` serves it.
    if (cleanPath.startsWith("/uploads/")) {
        cleanPath = `/api${cleanPath}`;
    }

    const baseClean = BASE.replace(/\/api\/?$/, "");
    return `${baseClean}${cleanPath}`;
};

const getToken = () => localStorage.getItem("auth_token");

export const getActiveHRDepartment = () => {
    const v = localStorage.getItem("hr_active_department");
    return v && v.trim() ? v.trim().toLowerCase() : "head_office";
};

const getHRHeaders = (token) => ({
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    "X-HR-Department": getActiveHRDepartment(),
});

async function request(path, options = {}) {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${BASE}${normalizedPath}`;
    const token = getToken();
    const isHRRequest = normalizedPath.startsWith("/api/hr");
    try {
        const res = await fetch(url, {
            mode: "cors",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                ...(token ? { "Authorization": `Bearer ${token}` } : {}),
                ...(isHRRequest ? { "X-HR-Department": getActiveHRDepartment() } : {}),
                ...options.headers
            },
            ...options,
        });
        if (!res.ok) {
            if (res.status === 401) {
                localStorage.removeItem("auth_token");
                localStorage.removeItem("auth_user");
                localStorage.removeItem("app_current_user");
                window.location.href = "/login";
                return;
            }
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            // FastAPI validation details are an array. Convert them to a
            // readable message instead of showing "[object Object]".
            const detail = Array.isArray(err.detail)
                ? err.detail.map(issue => `${(issue.loc || []).filter(part => part !== "body").join(" → ") || "Input"}: ${issue.msg}`).join("; ")
                : err.detail;
            throw new Error(detail || `Server error: ${res.status}`);
        }
        if (res.status === 204) return null;
        return res.json();
    } catch (err) {
        console.error("Fetch error:", err);
        if (err.message.includes("Failed to fetch")) {
            throw new Error("Cannot connect to server. Please check if the backend is running on " + BASE);
        }
        throw err;
    }
}

const get = (path, params) => {
    const url = params
        ? `${path}?${new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== ""))).toString()}`
        : path;
    return request(url);
};
export const post = (path, body) => request(path, { method: "POST", body: JSON.stringify(body) });
const put = (path, body) => request(path, { method: "PUT", body: JSON.stringify(body) });
const del = (path, params) => {
    const url = params
        ? `${path}?${new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== ""))).toString()}`
        : path;
    return request(url, { method: "DELETE" });
};
const patch = (path, body) => request(path, { method: "PATCH", body: JSON.stringify(body) });


// ── Constants ────────────────────────────────────────────────────────────────
export const fetchConstants = () => get("/api/constants");

// ── Dashboard ────────────────────────────────────────────────────────────────
export const fetchDashboardStats = (includeGst = true) => get("/api/dashboard/stats", { gst: includeGst ? 1 : 0 });
export const fetchDashboardCharts = (year, month, includeGst = true) => {
    const params = { gst: includeGst ? 1 : 0 };
    if (year) params.year = year;
    if (month) params.month = month;
    return get("/api/dashboard/charts", params);
};
export const fetchRecentSales = (limit = 6, includeGst = true) => get("/api/dashboard/recent-sales", { limit, gst: includeGst ? 1 : 0 });
export const fetchDashboardClients = () => get("/api/dashboard/clients");
export const fetchMonthlyProductSales = (year, month, includeGst = true) => {
    const params = { gst: includeGst ? 1 : 0 };
    if (year) params.year = year;
    if (month) params.month = month;
    return get("/api/dashboard/monthly-product-sales", params);
};

// ── Purchase Orders ───────────────────────────────────────────────────────────
export const fetchPurchaseOrders = (params) => get("/api/purchase-orders", { limit: 10000, ...params });
export const fetchPurchaseOrder = (id, openedBy) =>
    get(`/api/purchase-orders/${id}`, openedBy ? { opened_by: openedBy } : undefined);
export const createPurchaseOrder = (body) => post("/api/purchase-orders", body);
export const updatePurchaseOrder = (id, body) => put(`/api/purchase-orders/${id}`, body);
export const deletePurchaseOrder = (id, deletedBy) => del(`/api/purchase-orders/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const bulkDeletePurchaseOrders = (ids, deletedBy) => post("/api/purchase-orders/bulk-delete", { ids, deleted_by: deletedBy });
export const shortClosePurchaseOrder = (id, body) => post(`/api/purchase-orders/${id}/short-close`, body);
export const uploadPOFile = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/purchase-orders/upload`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
};

// ── PO Export / Import ────────────────────────────────────────────────────────
export const exportPurchaseOrders = async () => {
    const token = getToken();
    const res = await fetch(`${BASE}/api/purchase-orders/export`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `purchase-orders-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const importPurchaseOrders = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/purchase-orders/import?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        throw new Error(err.detail || "Import failed");
    }
    return res.json();
};

// ── Work Orders ────────────────────────────────────────────────────────────────
export const fetchWorkOrders = (params) => get("/api/work-orders", { limit: 10000, ...params });
export const fetchWorkOrder = (id, openedBy) =>
    get(`/api/work-orders/${id}`, openedBy ? { opened_by: openedBy } : undefined);
export const createWorkOrder = (body) => post("/api/work-orders", body);
export const updateWorkOrder = (id, body) => put(`/api/work-orders/${id}`, body);
export const deleteWorkOrder = (id, deletedBy) => del(`/api/work-orders/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const bulkDeleteWorkOrders = (ids, deletedBy) => post("/api/work-orders/bulk-delete", { ids, deleted_by: deletedBy });
export const closeWorkOrder = (id, body) => post(`/api/work-orders/${id}/close`, body);
export const fetchNextWONumber = () => get("/api/work-orders/next-number");
export const uploadWorkOrderFile = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/work-orders/upload`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
};

// ── Work Order Export / Import ────────────────────────────────────────────────
export const exportWorkOrders = async () => {
    const token = getToken();
    const res = await fetch(`${BASE}/api/work-orders/export`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `work-orders-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const importWorkOrders = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/work-orders/import?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errorMessage = Array.isArray(err.detail) ? err.detail.map(e => e.msg).join(", ") : (err.detail || "Import failed");
        throw new Error(errorMessage);
    }
    return res.json();
};

// ── Work Order Reports ────────────────────────────────────────────────────────
export const fetchWorkOrderReport = (params) => get("/api/work-order-reports", params);

export const exportWorkOrderReport = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") qp.set(k, v); });
    const qs = qp.toString();
    const res = await fetch(`${BASE}/api/work-order-reports/export${qs ? `?${qs}` : ""}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `work-order-report-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const exportCombinedWorkOrderReport = async (sheets, params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams({ sheets: sheets.join(",") });
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") qp.set(k, v); });
    const res = await fetch(`${BASE}/api/work-order-reports/export-combined?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `work-order-reports-combined-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};

export const importCombinedWorkOrderReport = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/work-order-reports/import-combined?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errorMessage = Array.isArray(err.detail) ? err.detail.map(e => e.msg).join(", ") : (err.detail || "Import failed");
        throw new Error(errorMessage);
    }
    return res.json();
};

// ── Sales ────────────────────────────────────────────────────────────────────
export const fetchSales = (params) => get("/api/sales", { limit: 10000, ...params });
export const fetchSale = (id) => get(`/api/sales/${id}`);
export const createSale = (body) => post("/api/sales", body);
export const updateSale = (id, body) => put(`/api/sales/${id}`, body);
export const deleteSale = (id, deletedBy) => del(`/api/sales/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const bulkDeleteSales = (ids, deletedBy) => post("/api/sales/bulk-delete", { ids, deleted_by: deletedBy });
export const addSaleActivity = (id, body) => post(`/api/sales/${id}/activities`, body);
export const addSaleDispatch = (id, body) => post(`/api/sales/${id}/dispatches`, body);
export const markSaleDelivered = (id, body) => put(`/api/sales/${id}/mark-delivered`, body);
export const uploadInvoiceFile = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/sales/upload`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
};

// ── Sales Export / Import ─────────────────────────────────────────────────────
export const exportSales = async () => {
    const token = getToken();
    const res = await fetch(`${BASE}/api/sales/export`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const importSales = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/sales/import?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errorMessage = Array.isArray(err.detail) ? err.detail.map(e => e.msg).join(", ") : (err.detail || "Import failed");
        throw new Error(errorMessage);
    }
    return res.json();
};

// ── Work Order Sales ─────────────────────────────────────────────────────────
export const fetchWorkOrderSales = (params) => get("/api/work-order-sales", { limit: 10000, ...params });
export const fetchWorkOrderSale = (id) => get(`/api/work-order-sales/${id}`);
export const createWorkOrderSale = (body) => post("/api/work-order-sales", body);
export const updateWorkOrderSale = (id, body) => put(`/api/work-order-sales/${id}`, body);
export const deleteWorkOrderSale = (id, deletedBy) => del(`/api/work-order-sales/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const bulkDeleteWorkOrderSales = (ids, deletedBy) => post("/api/work-order-sales/bulk-delete", { ids, deleted_by: deletedBy });
export const addWorkOrderSaleActivity = (id, body) => post(`/api/work-order-sales/${id}/activities`, body);
export const addWorkOrderSaleDispatch = (id, body) => post(`/api/work-order-sales/${id}/dispatches`, body);
export const deleteWorkOrderSaleDispatch = (id, dispatchId, deletedBy) => del(`/api/work-order-sales/${id}/dispatches/${dispatchId}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const markWorkOrderSaleDelivered = (id, body) => put(`/api/work-order-sales/${id}/mark-delivered`, body);
export const uploadWorkOrderSaleFile = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/work-order-sales/upload`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
};

// ── Work Order Sales Export / Import ──────────────────────────────────────────
export const exportWorkOrderSales = async () => {
    const token = getToken();
    const res = await fetch(`${BASE}/api/work-order-sales/export`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `work-order-sales-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const importWorkOrderSales = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/work-order-sales/import?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errorMessage = Array.isArray(err.detail) ? err.detail.map(e => e.msg).join(", ") : (err.detail || "Import failed");
        throw new Error(errorMessage);
    }
    return res.json();
};

// ── Work Order Sales Report ───────────────────────────────────────────────────
export const fetchWorkOrderSalesReport = (params) => get("/api/work-order-reports/sales", params);
export const fetchWOSalesFilterOptions = () => get("/api/work-order-reports/sales-filter-options");

// ── Inventory ────────────────────────────────────────────────────────────────
export const fetchInventory = () => get("/api/inventory");
export const createProduct = (body) => post("/api/inventory", body);
export const updateProduct = (id, body) => put(`/api/inventory/${id}`, body);
export const deleteProduct = (id) => del(`/api/inventory/${id}`);

// ── Clients & Projects ───────────────────────────────────────────────────────
export const fetchClients = (params) => get("/api/clients", { limit: 10000, ...params });
export const fetchClientStats = () => get("/api/clients/stats");
export const createClient = (body) => post("/api/clients", body);
export const updateClient = (id, body) => put(`/api/clients/${id}`, body);
export const mergeClients = (body) => post("/api/clients/merge", body);
export const deleteClient = (id, deletedBy) => del(`/api/clients/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const fetchProjects = (params) => get("/api/projects", { limit: 10000, ...params });
export const createProject = (body) => post("/api/projects", body);

// ── Item Master (PO Item field) ─────────────────────────────────────────────
export const fetchItemMasterList = (type = "PO") => get(`/api/item-master?type=${type}`);
export const createItemMasterItem = (body) => post("/api/item-master", body);
export const updateItemMasterItem = (id, body) => put(`/api/item-master/${id}`, body);
export const deleteItemMasterItem = (id, deletedBy, type = "PO") => del(`/api/item-master/${id}`, { deleted_by: deletedBy, type });
export const addItemMasterSize = (itemId, body) => post(`/api/item-master/${itemId}/sizes`, body);
export const updateItemMasterSize = (itemId, sizeId, body) => put(`/api/item-master/${itemId}/sizes/${sizeId}`, body);
export const deleteItemMasterSize = (itemId, sizeId, deletedBy, type = "PO") => del(`/api/item-master/${itemId}/sizes/${sizeId}`, { deleted_by: deletedBy, type });

// ── Records ──────────────────────────────────────────────────────────────────
export const fetchRecords = (params) => get("/api/records", { limit: 10000, ...params });
export const createRecord = (body) => post("/api/records", body);
export const updateRecord = (id, body) => put(`/api/records/${id}`, body);
export const deleteRecord = (id) => del(`/api/records/${id}`);

// ── Reports ──────────────────────────────────────────────────────────────────
export const fetchReport = (params) => get("/api/reports", params);
export const fetchFulfillmentReport = (params) => get("/api/reports/fulfillment", params);
export const fetchPendingPOs = () => get("/api/reports/pending-pos");
export const fetchPOFulfillmentSummary = (poId) => get(`/api/reports/po-fulfillment-summary/${poId}`);
export const fetchOverviewReport = () => get("/api/reports/overview");
export const fetchProductPendingReport = (params) => get("/api/reports/product-pending", params);
export const fetchSalesFilterOptions = () => get("/api/reports/sales-filter-options");

export const exportProductPendingReport = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") qp.set(k, v); });
    const res = await fetch(`${BASE}/api/reports/product-pending/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `product-wise-pending-analysis-${params.po_status?.toLowerCase() || "pending"}-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const exportReport = async (reportType, params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams({ report_type: reportType });
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") qp.set(k, v); });
    const res = await fetch(`${BASE}/api/reports/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportType}-report-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
};

export const importReport = async (file, reportType, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/reports/import?report_type=${reportType}&on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errorMessage = Array.isArray(err.detail) ? err.detail.map(e => e.msg).join(", ") : (err.detail || "Import failed");
        throw new Error(errorMessage);
    }
    return res.json();
};

export const exportCombinedReport = async (sheets, params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams({ sheets: sheets.join(",") });
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "") qp.set(k, v); });
    const res = await fetch(`${BASE}/api/reports/export-combined?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Export failed");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `reports-combined-${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};

export const importCombinedReport = async (file, onConflict = "skip", createdBy) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const qs = createdBy ? `&created_by=${encodeURIComponent(createdBy)}` : "";
    const res = await fetch(`${BASE}/api/reports/import-combined?on_conflict=${onConflict}${qs}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        throw new Error(err.detail || "Import failed");
    }
    return res.json();
};

// ── Documents (opens in new tab for printing) ─────────────────────────────────
export const openPODocument = (poId) => {
    window.open(`${BASE}/api/documents/po/${poId}?token=${encodeURIComponent(getToken() || "")}`, "_blank");
};
export const openWODocument = (woId) => {
    window.open(`${BASE}/api/documents/wo/${woId}?token=${encodeURIComponent(getToken() || "")}`, "_blank");
};
export const openInvoiceDocument = (saleId) => {
    window.open(`${BASE}/api/documents/invoice/${saleId}?token=${encodeURIComponent(getToken() || "")}`, "_blank");
};
export const downloadInvoiceDocument = (saleId) => {
    window.open(`${BASE}/api/documents/invoice/${saleId}?download=true&token=${encodeURIComponent(getToken() || "")}`, "_blank");
};
export const openWOInvoiceDocument = (saleId) => {
    window.open(`${BASE}/api/documents/wo-invoice/${saleId}`, "_blank");
};
export const downloadWOInvoiceDocument = (saleId) => {
    window.open(`${BASE}/api/documents/wo-invoice/${saleId}?download=true`, "_blank");
};

// ── Users ────────────────────────────────────────────────────────────────────
export const loginUser = (body) => post("/api/users/login", body);
export const registerUser = (body) => post("/api/users/register", body);
export const fetchUsers = () => get("/api/users");
export const updateUser = (id, body) => put(`/api/users/${id}`, body);
export const requestPasswordResetOtp = (body) => post("/api/users/password-reset/request", body);
export const confirmPasswordReset = (body) => post("/api/users/password-reset/confirm", body);
export const changePassword = (body) => post("/api/users/password/change", body);
export const fetchMyAccess = () => get("/api/application-access/me");
export const fetchApplicationAccessUsers = () => get("/api/application-access/users");
export const updateApplicationAccess = (id, body) => put(`/api/application-access/users/${id}`, body);
export const updateApplicationAccessUserName = (id, name) => patch(`/api/application-access/users/${id}/name`, { name });
export const deleteApplicationAccessUser = (id) => del(`/api/application-access/users/${id}`);
export const updateHRDepartmentAccess = (id, hr_department_access) =>
    put(`/api/application-access/users/${id}/hr-department`, { hr_department_access });
export const updateHRCategoryAccess = (id, categories, hr_role, hr_can_manage_masters) =>
    put(`/api/application-access/users/${id}/hr-categories`, {
        categories,
        ...(hr_role !== undefined ? { hr_role } : {}),
        ...(hr_can_manage_masters !== undefined ? { hr_can_manage_masters } : {}),
    });
export const fetchStoreDashboard = () => get("/api/store-purchase/dashboard");
export const fetchStoreInventory = () => get("/api/store-purchase/inventory");
export const fetchStockStatusList = () => get("/api/store-purchase/stock-status");
export const updateItemStockLimit = (id, payload) => put(`/api/store-purchase/stock-status/${id}`, typeof payload === "object" ? payload : { out_of_stock_limit: Number(payload) });
export const batchUpdateStockLimits = (items) => put("/api/store-purchase/stock-status/batch", { items });
export const fetchStoreOrders = () => get("/api/store-purchase/purchase-orders");
export const fetchStorePOSequenceConfig = () => get("/api/store-purchase/po-sequence-config");
export const updateStorePOSequenceConfig = (body) => post("/api/store-purchase/po-sequence-config", body);
export const fetchUnitConversionConfig = () => get("/api/store-purchase/unit-conversion-config");
export const updateUnitConversionConfig = (body) => post("/api/store-purchase/unit-conversion-config", body);
export const fetchLastPoPrice = (itemDescription, excludeOrderId = null) => {
    const params = new URLSearchParams({ item_description: itemDescription });
    if (excludeOrderId) params.append("exclude_order_id", excludeOrderId);
    return get(`/api/store-purchase/purchase-orders/last-po-price?${params.toString()}`);
};
export const createStoreItem = (body) => post("/api/store-purchase/inventory", body);
export const updateStoreItem = (id, body) => put(`/api/store-purchase/inventory/${id}`, body);
export const deleteStoreItem = (id) => del(`/api/store-purchase/inventory/${id}`);
export const issueStoreItem = (id, body) => post(`/api/store-purchase/inventory/${id}/issue`, body);
export const deleteStoreIssueTransaction = (txId) => del(`/api/store-purchase/inventory/transactions/${txId}`);
export const transferStoreItem = (id, body) => post(`/api/store-purchase/inventory/${id}/transfer`, body);
export const fetchStoreItemHistory = (id) => get(`/api/store-purchase/inventory/${id}/history`);
export const fetchStoreItemPONumbers = (id) => get(`/api/store-purchase/inventory/${id}/po-numbers`);
export const fetchAllStoreTransactions = () => get(`/api/store-purchase/inventory/all-transactions`);
export const createStoreOrder = (body) => post("/api/store-purchase/purchase-orders", body);
export const updateStoreOrder = (id, body) => put(`/api/store-purchase/purchase-orders/${id}`, body);
export const completeStoreOrder = (id) => post(`/api/store-purchase/purchase-orders/${id}/complete`, {});
export const shortCloseStoreOrder = (id, reason) => post(`/api/store-purchase/purchase-orders/${id}/short-close`, { reason });
export const deleteStoreOrder = (id) => del(`/api/store-purchase/purchase-orders/${id}`);
export const fetchPOApprovalSettings = (company = "rebar") => get("/api/store-purchase/approval-settings", { company });
export const createPOApprovalLevel = (body) => post("/api/store-purchase/approval-settings/levels", body);
export const updatePOApprovalLevel = (id, body) => put(`/api/store-purchase/approval-settings/levels/${id}`, body);
export const deletePOApprovalLevel = (id) => del(`/api/store-purchase/approval-settings/levels/${id}`);
export const removePOApprovalLevelApprover = (levelId, userId) => del(`/api/store-purchase/approval-settings/levels/${levelId}/approvers/${userId}`);
export const fetchMyPendingPOApprovals = () => get("/api/store-purchase/purchase-orders/pending-approvals");
export const fetchMyPONotifications = () => get("/api/store-purchase/my-po-notifications");
export const markPONotificationsRead = (ids) => post("/api/store-purchase/my-po-notifications/mark-read", { ids });
export const actOnPOApproval = (id, body) => post(`/api/store-purchase/purchase-orders/${id}/approval`, body);

// ── Store Work Orders (Separate from Purchase Orders & Marketing Work Orders) ──
export const fetchStoreWorkOrders = () => get("/api/store-purchase/work-orders");
export const fetchStoreWorkOrder = (id) => get(`/api/store-purchase/work-orders/${id}`);
export const createStoreWorkOrder = (body) => post("/api/store-purchase/work-orders", body);
export const updateStoreWorkOrder = (id, body) => put(`/api/store-purchase/work-orders/${id}`, body);
export const deleteStoreWorkOrder = (id) => del(`/api/store-purchase/work-orders/${id}`);
export const shortCloseStoreWorkOrder = (id, reason) => post(`/api/store-purchase/work-orders/${id}/short-close`, { reason });
export const uploadStoreWorkOrderBill = async (id, file) => {
    if (file && file.size > 200 * 1024) {
        throw new Error("Bill file size must be 200 KB or less.");
    }
    const token = getToken();
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${BASE}/api/store-purchase/work-orders/${id}/bill`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: form,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Bill upload failed");
    return res.json();
};
export const deleteStoreWorkOrderBill = (id) => del(`/api/store-purchase/work-orders/${id}/bill`);
export const fetchMyPendingWOApprovals = () => get("/api/store-purchase/work-orders/pending-approvals");
export const actOnWOApproval = (id, body) => post(`/api/store-purchase/work-orders/${id}/approval`, body);
export const fetchStoreWOSequenceConfig = () => get("/api/store-purchase/wo-sequence-config");
export const saveStoreWOSequenceConfig = (body) => post("/api/store-purchase/wo-sequence-config", body);
export const fetchWOApprovalSettings = () => get("/api/store-purchase/wo-approval-settings");
export const createWOApprovalLevel = (body) => post("/api/store-purchase/wo-approval-settings/levels", body);
export const updateWOApprovalLevel = (id, body) => put(`/api/store-purchase/wo-approval-settings/levels/${id}`, body);
export const deleteWOApprovalLevel = (id) => del(`/api/store-purchase/wo-approval-settings/levels/${id}`);
export const fetchWOSignatureConfig = () => get("/api/store-purchase/wo-signature-config");
export const addWOPreparedBy = (body) => post("/api/store-purchase/wo-signature-config/prepared-by/add", body);
export const removeWOPreparedBy = (entryId) => del(`/api/store-purchase/wo-signature-config/prepared-by/${entryId}`);
export const uploadWOPreparedBySignature = async (entryId, file) => {
    const token = getToken();
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${BASE}/api/store-purchase/wo-signature-config/prepared-by/${entryId}/signature`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: form,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Signature upload failed");
    return res.json();
};
export const updateWOSlabCheckedBy = (levelId, body) => put(`/api/store-purchase/wo-signature-config/levels/${levelId}/checked-by`, body);
export const updateWOSlabApprovedBy = (levelId, body) => put(`/api/store-purchase/wo-signature-config/levels/${levelId}/approved-by`, body);
export const uploadWOSlabSignature = async (levelId, role, file) => {
    const token = getToken();
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${BASE}/api/store-purchase/wo-signature-config/levels/${levelId}/signature?role=${encodeURIComponent(role)}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: form,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Signature upload failed");
    return res.json();
};
export const fetchStoreMaterialReceipts = () => get("/api/store-purchase/materials-received");
export const fetchDailyWiseReportConfig = () => get("/api/store-purchase/reports/daily-wise-config");
export const fetchInventoryVerifyStatus = () => get("/api/store-purchase/inventory-verify/status");
export const updateInventoryVerifyConfig = (payload) => put("/api/store-purchase/inventory-verify/config", payload);
export const submitInventoryVerification = (payload = {}) => post("/api/store-purchase/inventory-verify/verify", payload);
export const fetchItemPurchasePriceAnalysis = (params = {}) => get("/api/store-purchase/reports/item-price-analysis", params);
export const exportItemPurchasePriceAnalysisExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== "all")
        )
    );
    const res = await fetch(`${BASE}/api/store-purchase/reports/item-price-analysis/export/excel?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `item-purchase-price-analysis-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};
export const updateDailyWiseReportConfig = (data) => put("/api/store-purchase/reports/daily-wise-config", data);
export const uploadDailyWiseSignature = async (designation, file) => {
    const token = getToken();
    const form = new FormData();
    form.append("designation", designation);
    form.append("file", file);
    const res = await fetch(`${BASE}/api/store-purchase/reports/daily-wise-config/signature`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: form,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Signature upload failed");
    return res.json();
};
export const deleteDailyWiseSignature = (designation) =>
    del(`/api/store-purchase/reports/daily-wise-config/signature?designation=${encodeURIComponent(designation)}`);
export const verifyDailyWiseReport = (reportDate) => post("/api/store-purchase/reports/daily-wise-verify", { report_date: reportDate });
export const fetchStoreGroupWiseStockReport = (params = {}) => get("/api/store-purchase/reports/group-wise-stock", params);
export const exportStoreGroupWiseStockExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== false)
        )
    );
    const res = await fetch(`${BASE}/api/store-purchase/reports/group-wise-stock/export/excel?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `group-wise-stock-report-${params.date_from || "all"}-to-${params.date_to || "all"}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

// ── Group Wise Stock Report: Signature Configuration & Monthly Verification ──
export const fetchStoreReportSignatories = () => get("/api/store-purchase/reports/group-wise-stock/signatories");
export const createStoreReportSignatory = (body) => post("/api/store-purchase/reports/group-wise-stock/signatories", body);
export const updateStoreReportSignatory = (id, body) => put(`/api/store-purchase/reports/group-wise-stock/signatories/${id}`, body);
export const deleteStoreReportSignatory = (id) => del(`/api/store-purchase/reports/group-wise-stock/signatories/${id}`);
export const uploadStoreReportSignatoryImage = async (id, file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/store-purchase/reports/group-wise-stock/signatories/${id}/signature`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Signature upload failed" }));
        throw new Error(err.detail || "Signature upload failed");
    }
    return res.json();
};
export const fetchStoreReportVerificationConfig = () => get("/api/store-purchase/reports/group-wise-stock/verification-config");
export const updateStoreReportVerificationConfig = (body) => put("/api/store-purchase/reports/group-wise-stock/verification-config", body);
export const fetchStoreReportVerificationStatus = (month) =>
    get("/api/store-purchase/reports/group-wise-stock/verification-status", month ? { month } : {});
export const verifyStoreGroupStockReport = (month_key) =>
    post("/api/store-purchase/reports/group-wise-stock/verify", { month_key });
export const fetchStoreReportVerificationHistory = (month) =>
    get("/api/store-purchase/reports/group-wise-stock/verification-history", month ? { month } : {});
export const createStoreMaterialReceipt = (body) => post("/api/store-purchase/materials-received", body);
export const updateStoreMaterialReceipt = (id, body) => put(`/api/store-purchase/materials-received/${id}`, body);
export const createStoreCashPurchase = (body) => post("/api/store-purchase/cash-purchases", body);
export const updateStoreCashPurchase = (id, body) => put(`/api/store-purchase/cash-purchases/${id}`, body);
export const deleteStoreMaterialReceipt = (id) => del(`/api/store-purchase/materials-received/${id}`);
export const patchStoreMaterialReceiptBill = (id, body) => patch(`/api/store-purchase/materials-received/${id}/bill`, body);
export const patchStoreMaterialReceiptPayment = (id, body) => patch(`/api/store-purchase/materials-received/${id}/payment`, body);
export const uploadStoreMaterialReceiptBill = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/store-purchase/materials-received/upload`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Bill upload failed" }));
        throw new Error(err.detail || "Bill upload failed");
    }
    return res.json();
};

// ── PO Signature & Approval Configuration ─────────────────────────────────────
export const fetchPOSignatureConfig = (company = "rebar") => get("/api/store-purchase/po-signature-config", { company });
export const addPOPreparedBy = (body) => post("/api/store-purchase/po-signature-config/prepared-by/add", body);
export const removePOPreparedBy = (entryId) => del(`/api/store-purchase/po-signature-config/prepared-by/${entryId}`);
export const uploadPOPreparedBySignature = async (entryId, file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/store-purchase/po-signature-config/prepared-by/${entryId}/signature`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: formData,
    });
    if (!res.ok) { const err = await res.json().catch(() => ({ detail: "Upload failed" })); throw new Error(err.detail || "Upload failed"); }
    return res.json();
};
export const updatePOSlabCheckedBy = (levelId, body) => put(`/api/store-purchase/po-signature-config/levels/${levelId}/checked-by`, body);
export const updatePOSlabApprovedBy = (levelId, body) => put(`/api/store-purchase/po-signature-config/levels/${levelId}/approved-by`, body);
export const uploadPOSlabSignature = async (levelId, sigType, file) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = getToken();
    const res = await fetch(`${BASE}/api/store-purchase/po-signature-config/levels/${levelId}/signature?sig_type=${sigType}`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: formData,
    });
    if (!res.ok) { const err = await res.json().catch(() => ({ detail: "Upload failed" })); throw new Error(err.detail || "Upload failed"); }
    return res.json();
};

// ── Store Vendors ─────────────────────────────────────────────────────────────
export const fetchStoreVendors = () => get("/api/store-purchase/vendors");
export const createStoreVendor = (body) => post("/api/store-purchase/vendors", body);
export const updateStoreVendor = (id, body) => put(`/api/store-purchase/vendors/${id}`, body);
export const deleteStoreVendor = (id) => del(`/api/store-purchase/vendors/${id}`);

// ── User Approvals (admin only) ────────────────────────────────────────────
export const fetchPendingUsers = () => get("/api/users/pending");
export const approveUser = (id, workspace) => post(`/api/users/${id}/approve`, { workspace });
export const updateUserWorkspace = (id, workspace) => put(`/api/users/${id}/workspace`, { workspace });
export const rejectUser = (id) => post(`/api/users/${id}/reject`, {});

export const logoutUser = (workspace) => {
    const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : "";
    return request(`/api/users/logout${query}`, { method: "POST" });
};
export const forceLogoutUser = (userId, workspace) => {
    const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : "";
    return request(`/api/users/${userId}/force-logout${query}`, { method: "POST" });
};

// The request() helper already reads the token from localStorage and adds
// the Authorization header automatically — no need to pass it manually here.
export const heartbeat = () => request("/api/users/heartbeat", { method: "POST" });

export const fetchActiveSessions = () => get("/api/users/active-sessions");

// ── Logs ─────────────────────────────────────────────────────────────────────
export const fetchLogs = (limit = 100, workspace = "", user_name = "") => get("/api/logs", { limit, ...(workspace ? { workspace } : {}), ...(user_name ? { user_name } : {}) });

// Returns users who currently have the app open (SSE-based, instant)
export const fetchOnlineUsers = () => get("/api/logs/online-users");
export const fetchRecentLogins = (workspace = "") => get("/api/users/recent-logins", workspace ? { workspace } : {});

/**
 * Open a Server-Sent Events connection to receive new log entries in real time.
 * Passing user info registers the browser as "online" on the server side via the
 * SSE connection itself — no separate heartbeat or database table needed.
 *
 * @param {(log: object) => void} onLog      - called whenever the server pushes a new log
 * @param {(err: Event)  => void} [onError]  - called on connection error
 * @param {{ id, name, email }} [user]       - current authenticated user (for presence tracking)
 * @returns {EventSource} call .close() to disconnect
 */
export function openLogStream(onLog, onError, user = null, workspace = "", hrAll = false) {
    const params = new URLSearchParams();
    if (user?.id)    params.set("user_id",    user.id);
    if (user?.name)  params.set("user_name",  user.name);
    if (user?.email) params.set("user_email", user.email);
    if (workspace)   params.set("workspace",  workspace);
    if (hrAll)       params.set("hr_all",     "1");
    const token = getToken();
    if (token) params.set("token", token);

    const qs = params.toString();
    const es = new EventSource(`${BASE}/api/logs/stream${qs ? `?${qs}` : ""}`);
    es.onmessage = (e) => {
        try { onLog(JSON.parse(e.data)); } catch { /* malformed JSON — ignore */ }
    };
    if (onError) es.onerror = onError;
    return es;
}

// 🔹 UOM Management 🔹
export const fetchUomOptions = (type = "PO") => get("/api/uom", { type });
export const createUomOption = (body, type = "PO") => post(`/api/uom?type=${encodeURIComponent(type)}`, body);
export const updateUomOption = (id, body, type = "PO") => put(`/api/uom/${id}?type=${encodeURIComponent(type)}`, body);
export const deleteUomOption = (id, type = "PO") => del(`/api/uom/${id}`, { type });

// 🔹 Company Addresses 🔹
export const fetchCompanyAddresses = () => get("/api/company-addresses");
export const createCompanyAddress = (body) => post("/api/company-addresses", body);
export const updateCompanyAddress = (id, body) => put(`/api/company-addresses/${id}`, body);
export const deleteCompanyAddress = (id) => del(`/api/company-addresses/${id}`);
export const setCompanyAddressDefault = (id) => post(`/api/company-addresses/${id}/set-default`);

export const deleteProject = (id, deletedBy) => del(`/api/projects/${id}`, deletedBy ? { deleted_by: deletedBy } : undefined);
export const updateProject = (id, body) => put(`/api/projects/${id}`, body);
export const mergeProjects = (body) => post("/api/projects/merge", body);

export const increasePOQuantity = async (id, data) => {
    const token = localStorage.getItem("token");
    const response = await fetch(`${API_URL}/api/purchase-orders/${id}/increase-quantity`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Failed to increase PO quantity");
    }
    return response.json();
};

export const increaseWOQuantity = async (id, data) => {
    const token = localStorage.getItem("token");
    const response = await fetch(`${API_URL}/api/work-orders/${id}/increase-quantity`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Failed to increase Work Order quantity");
    }
    return response.json();
};

// ── Credit Notes ──────────────────────────────────────────────────────────────
export const fetchCreditNotes = (params = {}) => get("/api/credit-notes", params);
export const fetchNextCreditNoteNumber = (saleType) => get("/api/credit-notes/next-number", { sale_type: saleType });
export const fetchCreditNote = (id) => get(`/api/credit-notes/${id}`);
export const createCreditNote = (body) => post("/api/credit-notes", body);
export const updateCreditNote = (id, body) => put(`/api/credit-notes/${id}`, body);
export const cancelCreditNote = (id) => del(`/api/credit-notes/${id}`);
export const fetchCreditNotesBySale = (saleId) => get(`/api/credit-notes`, { sale_id: saleId, sale_type: "PO" });
export const fetchCreditNotesByWOSale = (woSaleId) => get(`/api/credit-notes`, { wo_sale_id: woSaleId, sale_type: "WO" });
export const fetchAlreadyCreditedSale = (saleId) => get(`/api/credit-notes/already-credited/sale/${saleId}`);
export const fetchAlreadyCreditedWOSale = (woSaleId) => get(`/api/credit-notes/already-credited/wo-sale/${woSaleId}`);
// Fetch all PO Sale invoices for the CN form dropdown
export const fetchAllSalesForCN = () => get("/api/sales", { limit: 100000 });
// Fetch all WO Sale invoices for the CN form dropdown
export const fetchAllWOSalesForCN = () => get("/api/work-order-sales", { limit: 100000 });

// ── Accounts Workspace ────────────────────────────────────────────────────────
export const fetchAccountsStore = () => get("/api/accounts/store");
export const fetchAccountsStoreDetail = (poId) => get(`/api/accounts/store/${poId}`);
export const fetchAccountsMarketing = () => get("/api/accounts/marketing");
export const updateAccountsAccess = (userId, payload) => put(`/api/application-access/users/${userId}`, payload);

// ── HR Department Workspace ───────────────────────────────────────────────────
export const fetchHRDashboard = (params = {}) => get("/api/hr/dashboard", params);

export const fetchHREmployees = (params = {}) => get("/api/hr/employees", params);
export const fetchHREmployee = (id) => get(`/api/hr/employees/${id}`);
export const createHREmployee = (body) => post("/api/hr/employees", body);
export const updateHREmployee = (id, body) => put(`/api/hr/employees/${id}`, body);
export const toggleHREmployeeStatus = (id, body = null) =>
    request(`/api/hr/employees/${id}/toggle-status`, {
        method: "PATCH",
        body: body ? JSON.stringify(body) : undefined,
    });
export const deleteHREmployee = (id) => del(`/api/hr/employees/${id}`);
export const reorderHREmployees = (employee_ids) => put("/api/hr/employees/reorder", { employee_ids });
export const fetchHRDesignations = () => get("/api/hr/employees/meta/designations");
export const fetchHRLocations = () => get("/api/hr/employees/meta/locations");
export const fetchNextHREmployeeCode = () => get("/api/hr/employees/meta/next-code");
export const fetchHRGroups = () => get("/api/hr/groups");
export const createHRGroup = (body) => post("/api/hr/groups", body);
export const updateHRGroup = (id, body) => put(`/api/hr/groups/${id}`, body);
export const deleteHRGroup = (id, force = false) => del(`/api/hr/groups/${id}`, force ? { force: true } : undefined);
export const fetchHRLocationList = () => get("/api/hr/locations");
export const createHRLocation = (body) => post("/api/hr/locations", body);
export const updateHRLocation = (id, body) => put(`/api/hr/locations/${id}`, body);
export const deleteHRLocation = (id, force = false) => del(`/api/hr/locations/${id}`, force ? { force: true } : undefined);

export const uploadHREmployeeDoc = async (empId, docType, file) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${BASE}/api/hr/employees/${empId}/upload/${docType}`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
};

export const deleteHREmployeeDoc = (empId, docType) => del(`/api/hr/employees/${empId}/upload/${docType}`);

export const fetchHRAttendance = (params = {}) => get("/api/hr/attendance", params);
export const markHRAttendance = (body) => post("/api/hr/attendance/mark", body);
export const markHROT = (body) => post("/api/hr/attendance/ot", body);
export const clearHROT = (params) => del("/api/hr/attendance/ot", params);
export const bulkMarkHRAttendance = (body) => post("/api/hr/attendance/bulk-mark", body);
export const fetchHRAttendanceCloseStatus = (month, year) => get("/api/hr/attendance/close-status", { month, year });
export const closeHRAttendance = (body) => post("/api/hr/attendance/close", body);
export const reopenHRAttendance = (body) => post("/api/hr/attendance/reopen", body);

// Locked Attendance Change Approval Workflow
export const fetchHRAttendanceChangeApprover = () => get("/api/hr/attendance/change-approver");
export const fetchHRAttendanceChangeApproverCandidates = () => get("/api/hr/attendance/change-approver/candidates");
export const setHRAttendanceChangeApprover = (user_id) => put("/api/hr/attendance/change-approver", { user_id });
export const fetchHRAttendanceChangeRequests = (status) => get("/api/hr/attendance/change-requests", status ? { status } : undefined);
export const createHRAttendanceChangeRequest = (body) => post("/api/hr/attendance/change-requests", body);
export const approveHRAttendanceChangeRequest = (id, remarks = "") => post(`/api/hr/attendance/change-requests/${id}/approve`, { remarks });
export const rejectHRAttendanceChangeRequest = (id, remarks = "") => post(`/api/hr/attendance/change-requests/${id}/reject`, { remarks });

export const fetchHRPerformanceSelection = () => get("/api/hr/attendance/performance/selection");
export const updateHRPerformanceSelection = (employee_ids) =>
    put("/api/hr/attendance/performance/selection", { employee_ids });
export const fetchHRAttendancePerformance = (params = {}) =>
    get("/api/hr/attendance/performance", params);
export const exportHRAttendancePerformance = async (params = {}, monthLabel = "") => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== false)
        )
    );
    const res = await fetch(`${BASE}/api/hr/attendance/performance/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const suffix = monthLabel ? `${monthLabel}_` : "";
    a.download = `Attendance_Performance_${suffix}${params.year || new Date().getFullYear()}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

export const fetchHRLeavePopupInfo = (params = {}) => get("/api/hr/leave/popup-info", params);
export const fetchHRLeaveBalances = (params = {}) => get("/api/hr/leave/balances", params);
export const fetchHREmployeeLeaveDetails = (employeeId, params = {}) =>
    get(`/api/hr/leave/employee/${employeeId}`, params);
export const adjustHREmployeeLeave = (body) => post("/api/hr/leave/adjust", body);
export const manualEditHRLeaveBalance = (body) => post("/api/hr/leave/manual-edit", body);
export const encashHRPaidLeave = (body) => post("/api/hr/leave/encash", body);
export const fetchHREncashmentHistory = (params = {}) => get("/api/hr/leave/encashment-history", params);
export const fetchHRAttendanceReport = (params = {}) => get("/api/hr/attendance/report", params);
export const fetchHRAttendanceReportEmployeeDetails = (empId, params = {}) =>
    get(`/api/hr/attendance/report/employee/${empId}`, params);
export const exportHRAttendanceReportExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== false)
        )
    );
    const res = await fetch(`${BASE}/api/hr/attendance/report/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const label = params.mode === "year" ? `Full_Year_${params.year}` : `M${params.month}_${params.year}`;
    a.download = `Attendance_Report_${label}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};
export const exportHRLeaveBalancesExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== false)
        )
    );
    const res = await fetch(`${BASE}/api/hr/leave/balances/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Leave_Balance_${params.year || 2027}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

export const fetchHRSalaryConfig = () => get("/api/hr/salary/config");
export const updateHRSalaryConfig = (body) => put("/api/hr/salary/config", body);

export const previewHRSalary = (body) => post("/api/hr/salary/preview", body);
export const generateHRSalary = (body) => post("/api/hr/salary/generate", body);
export const fetchHRSalaries = (params = {}) => get("/api/hr/salary", params);
export const exportHRSalaryExcel = async (params = {}, monthLabel = "") => {
    const token = getToken();
    const qp = new URLSearchParams(
        Object.fromEntries(
            Object.entries(params).filter(([, v]) => v != null && v !== "" && v !== false)
        )
    );
    const res = await fetch(`${BASE}/api/hr/salary/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Excel export failed");
    }
    const blob = await res.blob();
    const modeTag = params.mode === "group_wise" ? "GroupWise_" : "";
    const suffix = monthLabel ? `${monthLabel}_` : "";
    const filename = `Salary_Sheet_${modeTag}${suffix}${params.year || new Date().getFullYear()}.xlsx`;

    if (typeof window !== "undefined" && typeof window.showSaveFilePicker === "function") {
        const handle = await window.showSaveFilePicker({
            suggestedName: filename,
            types: [
                {
                    description: "Excel Workbook",
                    accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] },
                },
            ],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
};
export const fetchHRSalary = (id) => get(`/api/hr/salary/${id}`);
export const updateHRSalary = (id, body) => put(`/api/hr/salary/${id}`, body);
export const recalculateHRSalary = (id) => post(`/api/hr/salary/${id}/recalculate`);
export const recalculateMonthHRSalaries = (body) => post("/api/hr/salary/recalculate-month", body);
export const approveHRSalary = (id) => post(`/api/hr/salary/${id}/approve`);
export const markHRSalaryPaid = (id, body) => post(`/api/hr/salary/${id}/mark-paid`, body);
export const holdHRSalary = (id) => post(`/api/hr/salary/${id}/hold`);
export const deleteHRSalary = (id) => del(`/api/hr/salary/${id}`);
export const fetchHRSalarySlip = (id) => get(`/api/hr/salary/${id}/slip`);
export const fetchHRCategories = () => get("/api/hr/categories");
export const createHRCategory = (name) => post("/api/hr/categories", { name });
export const updateHRCategory = (id, name) => put(`/api/hr/categories/${id}`, { name });
export const deleteHRCategory = (id) => del(`/api/hr/categories/${id}`);
export const uploadHRSalaryProof = async (salId, file) => {
    const token = getToken();
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${BASE}/api/hr/salary/${salId}/upload-proof`, {
        method: "POST",
        headers: getHRHeaders(token),
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Proof upload failed");
    }
    return res.json();
};

// ── PF & ESI Management Module ───────────────────────────────────────────────
export const fetchPFESIEmployees = () => get("/api/hr/pf-esi/employees");

export const fetchPFDetails = (params = {}) => get("/api/hr/pf-details", params);
export const fetchPFDetail = (id) => get(`/api/hr/pf-details/${id}`);
export const createPFDetail = (body) => post("/api/hr/pf-details", body);
export const updatePFDetail = (id, body) => put(`/api/hr/pf-details/${id}`, body);
export const deletePFDetail = (id) => del(`/api/hr/pf-details/${id}`);
export const exportPFDetailsExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qp.set(k, String(v));
    });
    const res = await fetch(`${BASE}/api/hr/pf-details/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to export PF Details Excel");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "PF_Details_Summary.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};

export const fetchESIDetails = (params = {}) => get("/api/hr/esi-details", params);
export const fetchESIDetail = (id) => get(`/api/hr/esi-details/${id}`);
export const createESIDetail = (body) => post("/api/hr/esi-details", body);
export const updateESIDetail = (id, body) => put(`/api/hr/esi-details/${id}`, body);
export const deleteESIDetail = (id) => del(`/api/hr/esi-details/${id}`);
export const exportESIDetailsExcel = async (params = {}) => {
    const token = getToken();
    const qp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qp.set(k, String(v));
    });
    const res = await fetch(`${BASE}/api/hr/esi-details/export?${qp.toString()}`, {
        headers: getHRHeaders(token),
    });
    if (!res.ok) throw new Error("Failed to export ESI Details Excel");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ESI_Details_Summary.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};

// ── Employee Birthday Display Management (Super Admin) ───────────────────────
export const fetchHRTodayBirthdays = () => get("/api/hr/birthdays/today");
export const fetchHRBirthdaySettings = () => get("/api/hr/birthdays/settings");
export const updateHRBirthdaySettings = (employee_ids) =>
    put("/api/hr/birthdays/settings", { employee_ids });


// ---------------------------------------------------------------------------
// Data Verification System – Marketing Reports
// ---------------------------------------------------------------------------
export const fetchDataVerificationStatus = () => get("/api/data-verification/status");
export const verifyData = (notes = "") => post("/api/data-verification/verify", { notes });
export const fetchDataVerificationHistory = () => get("/api/data-verification/history");
export const fetchDataVerificationPermissions = () => get("/api/data-verification/permissions");
export const fetchDataVerificationEligibleUsers = () => get("/api/data-verification/eligible-users");
export const grantDataVerificationPermission = (user_id) => post("/api/data-verification/permissions", { user_id });
export const revokeDataVerificationPermission = (user_id) => del(`/api/data-verification/permissions/${user_id}`);

// ---------------------------------------------------------------------------
// Production Management Workspace – Rebar Couplers India Pvt. Ltd.
// ---------------------------------------------------------------------------
export const fetchProdMyPermissions = () => get("/api/production/permissions/me");
export const fetchProdUserPermissions = () => get("/api/production/permissions");
export const updateProdUserPermissions = (userId, body) => put(`/api/production/permissions/${userId}`, body);

export const fetchProdSettings = () => get("/api/production/settings");
export const updateProdSettings = (body) => put("/api/production/settings", body);
export const saveProdOperatorNames = (operator_names, unit = "coupler") => put("/api/production/operator-names", { operator_names, unit });
export const renameMachineCategory = (body) => put("/api/production/machine-categories/rename", body);
export const deleteMachineCategory = (name) => del(`/api/production/machine-categories?name=${encodeURIComponent(name)}`);

export const fetchProdDashboard = (params) => {
    if (!params) return get("/api/production/dashboard");
    if (typeof params === "string") return get("/api/production/dashboard", { target_date: params });
    return get("/api/production/dashboard", params);
};

export const fetchProdSizes = (activeOnly = false, unit = "coupler") => get("/api/production/sizes", { ...(activeOnly ? { active_only: true } : {}), unit });
export const createProdSize = (body) => post("/api/production/sizes", body);
export const updateProdSize = (id, body) => put(`/api/production/sizes/${id}`, body);

export const fetchProdMachines = (params = {}) => get("/api/production/machines", params);
export const createProdMachine = (body) => post("/api/production/machines", body);
export const updateProdMachine = (id, body) => put(`/api/production/machines/${id}`, body);
export const deleteProdMachine = (id) => del(`/api/production/machines/${id}`);

export const fetchProdDowntime = (machineId) => get("/api/production/downtime", machineId ? { machine_id: machineId } : {});
export const createProdDowntime = (body) => post("/api/production/downtime", body);

export const fetchMachineActivities = (params = {}) => get("/api/production/machine-activities", params);
export const createMachineActivity = (body) => post("/api/production/machine-activities", body);
export const updateMachineActivity = (id, body) => put(`/api/production/machine-activities/${id}`, body);
export const deleteMachineActivity = (id) => del(`/api/production/machine-activities/${id}`);

export const fetchProdHREmployees = () => get("/api/production/hr-employees");
export const fetchProdShifts = () => get("/api/production/shifts");
export const updateProdShift = (id, body) => put(`/api/production/shifts/${id}`, body);
export const toggleCloseProdShift = (id, reopen = false) => post(`/api/production/shifts/${id}/close?reopen=${reopen ? "true" : "false"}`, {});

export const fetchProdAssignments = (params = {}) => get("/api/production/assignments", params);
export const createProdAssignment = (body) => post("/api/production/assignments", body);
export const deactivateProdAssignment = (id) => del(`/api/production/assignments/${id}`);

export const fetchProdCustomerOrders = () => get("/api/production/customer-orders");
export const fetchProdStoreRawMaterials = () => get("/api/production/store-raw-materials");

export const fetchProdPlans = (params = {}) => get("/api/production/plans", params);
export const createProdPlan = (body) => post("/api/production/plans", body);
export const updateProdPlanStatus = (id, status) => patch(`/api/production/plans/${id}/status?status=${encodeURIComponent(status)}`, {});

export const fetchProdRawMaterials = () => get("/api/production/raw-materials");
export const createProdRawMaterialBatch = (body) => post("/api/production/raw-materials", body);
export const deleteProdRawMaterialBatch = (id) => del(`/api/production/raw-materials/${id}`);
export const issueProdRawMaterial = (body) => post("/api/production/raw-materials/issue", body);
export const updateProdRawMaterialIssue = (id, body) => put(`/api/production/raw-materials/issue/${id}`, body);
export const deleteProdRawMaterialIssue = (id) => del(`/api/production/raw-materials/issue/${id}`);
export const fetchProdDispatches = () => get("/api/production/dispatches");
export const createProdDispatch = (body) => post("/api/production/dispatches", body);
export const fetchProdFGSummary = (params) => get("/api/production/finished-goods-summary", params);
export const addProdOpeningFG = (body) => post("/api/production/finished-goods/opening-stock", body);
export const updateProdOpeningFG = (body) => put("/api/production/finished-goods/opening-stock", body);

export const fetchCouplerStockOverview = (params = {}) => get("/api/production/coupler-stock/overview", params);
export const addCouplerSFOpening = (body) => post("/api/production/coupler-stock/semi-finished/opening", body);
export const addCouplerCNCProduction = (body) => post("/api/production/coupler-stock/semi-finished/cnc-production", body);
export const addCouplerPunchingTransfer = (body) => post("/api/production/coupler-stock/punching-transfer", body);
export const addCouplerFFOpening = (body) => post("/api/production/coupler-stock/final-finished/opening", body);
export const addCouplerFFDispatch = (body) => post("/api/production/coupler-stock/final-finished/dispatch", body);
export const updateCouplerStockTx = (id, body) => put(`/api/production/coupler-stock/transactions/${id}`, body);
export const deleteCouplerStockTx = (id) => del(`/api/production/coupler-stock/transactions/${id}`);
export const fetchCouplerStockLedger = (params = {}) => get("/api/production/coupler-stock/ledger", params);
export const exportCouplerStockLedgerExcel = async (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const url = `${BASE}/api/production/coupler-stock/ledger/excel${qs.toString() ? `?${qs.toString()}` : ""}`;
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error("Failed to export Coupler Stock Ledger Excel");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "coupler_stock_ledger.xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
};

export const fetchProdStageStock = () => get("/api/production/stage-stock");
export const fetchProdStageLedger = (params = {}) => get("/api/production/stage-stock/ledger", params);

export const fetchProdEntries = (params = {}) => get("/api/production/entries", params);
export const createProdEntry = (body) => post("/api/production/entries", body);
export const approveProdEntry = (id) => post(`/api/production/entries/${id}/approve`, {});
export const correctProdEntry = (id, body) => put(`/api/production/entries/${id}/correct`, body);
export const deleteProdEntry = (id) => del(`/api/production/entries/${id}`);

export const fetchProdQualityInspections = () => get("/api/production/quality-inspections");
export const createProdQualityInspection = (body) => post("/api/production/quality-inspections", body);

export const fetchProdRejections = (reworkStatus) => get("/api/production/rejections", reworkStatus ? { rework_status: reworkStatus } : {});
export const updateProdRejectionRework = (id, body) => post(`/api/production/rejections/${id}/rework`, body);

export const fetchProdPacking = () => get("/api/production/packing");
export const createProdPacking = (body) => post("/api/production/packing", body);

export const fetchProdAuditLogs = (entityType) => get("/api/production/audit-logs", entityType ? { entity_type: entityType } : {});

export const fetchProdReport = (reportType, params = {}) => get(`/api/production/reports/${reportType}`, params);
export const exportProdReportExcel = async (reportType, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const url = `${BASE}/api/production/reports/${reportType}/export/excel${qs.toString() ? `?${qs.toString()}` : ""}`;
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error("Failed to export Excel report");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `production_${reportType}_report.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};

// ---------------------------------------------------------------------------
// Micropile Production Workspace API
// ---------------------------------------------------------------------------
export const fetchMPHREmployees = () => get("/api/production/micropile/hr-employees");
export const fetchMPDashboard = (params = {}) => get("/api/production/micropile/dashboard", params);

export const fetchMPMachines = (params = {}) => get("/api/production/micropile/machines", params);
export const createMPMachine = (body) => post("/api/production/micropile/machines", body);
export const updateMPMachine = (id, body) => put(`/api/production/micropile/machines/${id}`, body);
export const deleteMPMachine = (id) => del(`/api/production/micropile/machines/${id}`);
export const fetchMPMachineCategories = () => get("/api/production/micropile/machine-categories");
export const addMPMachineCategory = (body) => post("/api/production/micropile/machine-categories", body);
export const renameMPMachineCategory = (body) => put("/api/production/micropile/machine-categories/rename", body);
export const deleteMPMachineCategory = (value) => del(`/api/production/micropile/machine-categories?value=${encodeURIComponent(value)}`);
export const fetchMPMachineActivities = (params = {}) => get("/api/production/micropile/machine-activities", params);
export const createMPMachineActivity = (body) => post("/api/production/micropile/machine-activities", body);
export const updateMPMachineActivity = (id, body) => put(`/api/production/micropile/machine-activities/${id}`, body);
export const deleteMPMachineActivity = (id) => del(`/api/production/micropile/machine-activities/${id}`);
export const fetchMPMaintenance = (params = {}) => get("/api/production/micropile/machines/maintenance", params);
export const createMPMaintenance = (body) => post("/api/production/micropile/machines/maintenance", body);

export const fetchMPShifts = () => get("/api/production/micropile/shifts");
export const createMPShift = (body) => post("/api/production/micropile/shifts", body);
export const updateMPShift = (id, body) => put(`/api/production/micropile/shifts/${id}`, body);
export const fetchMPAssignments = () => get("/api/production/micropile/assignments");
export const createMPAssignment = (body) => post("/api/production/micropile/assignments", body);
export const deleteMPAssignment = (id) => del(`/api/production/micropile/assignments/${id}`);

export const fetchMPRawMaterials = () => get("/api/production/micropile/raw-materials");
export const createMPRawMaterial = (body) => post("/api/production/micropile/raw-materials", body);
export const updateMPRawMaterial = (id, body) => put(`/api/production/micropile/raw-materials/${id}`, body);
export const fetchMPRawMaterialIssues = () => get("/api/production/micropile/raw-materials/issues");
export const issueMPRawMaterial = (body) => post("/api/production/micropile/raw-materials/issue", body);
export const updateMPRawMaterialIssue = (id, body) => put(`/api/production/micropile/raw-materials/issue/${id}`, body);
export const deleteMPRawMaterialIssue = (id) => del(`/api/production/micropile/raw-materials/issue/${id}`);

export const fetchMPStageStock = (params = {}) => get("/api/production/micropile/stage-stock", params);

export const fetchMPCutting = () => get("/api/production/micropile/cutting");
export const createMPCutting = (body) => post("/api/production/micropile/cutting", body);
export const fetchMPThreading = () => get("/api/production/micropile/threading");
export const createMPThreading = (body) => post("/api/production/micropile/threading", body);
export const fetchMPCNC = () => get("/api/production/micropile/cnc");
export const createMPCNC = (body) => post("/api/production/micropile/cnc", body);
export const fetchMPPainting = () => get("/api/production/micropile/painting");
export const createMPPainting = (body) => post("/api/production/micropile/painting", body);
export const fetchMPDispatches = () => get("/api/production/micropile/dispatches");
export const createMPDispatch = (body) => post("/api/production/micropile/dispatches", body);
export const fetchMPFGSummary = (params) => get("/api/production/micropile/finished-goods-summary", params);
export const addMPOpeningFG = (body) => post("/api/production/micropile/finished-goods/opening-stock", body);
export const updateMPOpeningFG = (body) => put("/api/production/micropile/finished-goods/opening-stock", body);

export const fetchMPReport = (reportType, params = {}) => get(`/api/production/micropile/reports/${reportType}`, params);
export const exportMPReportExcel = async (reportType, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const url = `${BASE}/api/production/micropile/reports/${reportType}/export/excel${qs.toString() ? `?${qs.toString()}` : ""}`;
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error("Failed to export Micropile Excel report");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `micropile_${reportType}_report.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};

// ---------------------------------------------------------------------------
// DCP Anchor Production Workspace API
// ---------------------------------------------------------------------------
export const fetchDCPHREmployees = () => get("/api/production/dcp/hr-employees");
export const fetchDCPDashboard = (params = {}) => get("/api/production/dcp/dashboard", params);
export const fetchDCPSettings = () => get("/api/production/dcp/settings");
export const saveDCPSettings = (values) => put("/api/production/dcp/settings", { values });

export const fetchDCPMachines = (params = {}) => get("/api/production/dcp/machines", params);
export const createDCPMachine = (body) => post("/api/production/dcp/machines", body);
export const updateDCPMachine = (id, body) => put(`/api/production/dcp/machines/${id}`, body);
export const deleteDCPMachine = (id) => del(`/api/production/dcp/machines/${id}`);
export const fetchDCPMachineCategories = () => get("/api/production/dcp/machine-categories");
export const addDCPMachineCategory = (body) => post("/api/production/dcp/machine-categories", body);
export const renameDCPMachineCategory = (body) => put("/api/production/dcp/machine-categories/rename", body);
export const deleteDCPMachineCategory = (value) => del(`/api/production/dcp/machine-categories?value=${encodeURIComponent(value)}`);
export const fetchDCPMachineActivities = (params = {}) => get("/api/production/dcp/machine-activities", params);
export const createDCPMachineActivity = (body) => post("/api/production/dcp/machine-activities", body);
export const updateDCPMachineActivity = (id, body) => put(`/api/production/dcp/machine-activities/${id}`, body);
export const deleteDCPMachineActivity = (id) => del(`/api/production/dcp/machine-activities/${id}`);
export const fetchDCPMaintenance = () => get("/api/production/dcp/machines/maintenance");
export const createDCPMaintenance = (body) => post("/api/production/dcp/machines/maintenance", body);

export const fetchDCPShifts = () => get("/api/production/dcp/shifts");
export const updateDCPShift = (id, body) => put(`/api/production/dcp/shifts/${id}`, body);
export const fetchDCPAssignments = () => get("/api/production/dcp/assignments");
export const createDCPAssignment = (body) => post("/api/production/dcp/assignments", body);
export const deleteDCPAssignment = (id) => del(`/api/production/dcp/assignments/${id}`);

export const fetchDCPRawMaterials = () => get("/api/production/dcp/raw-materials");
export const createDCPRawMaterial = (body) => post("/api/production/dcp/raw-materials", body);
export const updateDCPRawMaterial = (id, body) => put(`/api/production/dcp/raw-materials/${id}`, body);
export const fetchDCPRawMaterialIssues = () => get("/api/production/dcp/raw-materials/issues");
export const issueDCPRawMaterial = (body) => post("/api/production/dcp/raw-materials/issue", body);
export const updateDCPRawMaterialIssue = (id, body) => put(`/api/production/dcp/raw-materials/issue/${id}`, body);
export const deleteDCPRawMaterialIssue = (id) => del(`/api/production/dcp/raw-materials/issue/${id}`);

export const fetchDCPStageStock = (params = {}) => get("/api/production/dcp/stage-stock", params);
export const fetchDCPEntries = (params = {}) => get("/api/production/dcp/entries", params);
export const createDCPEntry = (body) => post("/api/production/dcp/entries", body);
export const fetchDCPDispatches = () => get("/api/production/dcp/dispatches");
export const createDCPDispatch = (body) => post("/api/production/dcp/dispatches", body);
export const fetchDCPFGSummary = (params) => get("/api/production/dcp/finished-goods-summary", params);
export const addDCPOpeningFG = (body) => post("/api/production/dcp/finished-goods/opening-stock", body);
export const updateDCPOpeningFG = (body) => put("/api/production/dcp/finished-goods/opening-stock", body);

export const fetchDCPReport = (reportType, params = {}) => get(`/api/production/dcp/reports/${reportType}`, params);
export const exportDCPReportExcel = async (reportType, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const url = `${BASE}/api/production/dcp/reports/${reportType}/export/excel${qs.toString() ? `?${qs.toString()}` : ""}`;
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error("Failed to export DCP Anchor Excel report");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dcp_anchor_${reportType}_report.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};

// ---------------------------------------------------------------------------
// Gate Pass Management API (Store Purchase / Work Orders Workspace)
// ---------------------------------------------------------------------------
export const fetchGatePassSummary = () => get("/api/gate-passes/summary");
export const fetchGatePasses = (params = {}) => get("/api/gate-passes", params);
export const fetchGatePassDetail = (id) => get(`/api/gate-passes/${id}`);
export const createGatePass = (body) => post("/api/gate-passes", body);
export const updateGatePass = (id, body) => put(`/api/gate-passes/${id}`, body);
export const receiveGatePassReturn = (id, body) => post(`/api/gate-passes/${id}/returns`, body);
export const closeGatePassDispatch = (id, body) => post(`/api/gate-passes/${id}/dispatch-close`, body);
export const approveGatePass = (id, body) => post(`/api/gate-passes/${id}/approve`, body);
export const fetchMyPendingGatePassApprovals = () => get("/api/gate-passes/my-pending-approvals");
export const fetchGatePassUsers = () => get("/api/gate-passes/users");
export const fetchGatePassConfig = () => get("/api/gate-passes/config");
export const updateGatePassConfig = (body) => put("/api/gate-passes/config", body);
export const fetchGatePassReport = (reportType, params = {}) => get(`/api/gate-passes/reports/${reportType}`, params);
export const exportGatePassReportExcel = async (reportType, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const url = `${BASE}/api/gate-passes/reports/${reportType}/export-excel${qs.toString() ? `?${qs.toString()}` : ""}`;
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error("Failed to export Gate Pass Excel report");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `gate_pass_${reportType}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
};


