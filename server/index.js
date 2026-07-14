import "dotenv/config";

import crypto from "node:crypto";
import fs from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import express from "express";
import multer from "multer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const uploadDir = path.join(rootDir, "uploads");
const storePath = path.join(dataDir, "executor-store.json");

const port = Number(process.env.EXECUTOR_PLATFORM_PORT || 8787);
const epbBackendUrl = (process.env.EPB_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const authSecret = process.env.EXECUTOR_AUTH_SECRET;
const integrationApiKey = process.env.EPB_INTEGRATION_API_KEY || "";

if (!authSecret) {
  throw new Error("EXECUTOR_AUTH_SECRET is required. Copy .env.example to .env and set a long random value.");
}

const app = express();
app.use(express.json({ limit: "5mb" }));

function decodeUploadFileName(value = "") {
  const name = path.basename(String(value || "document"));
  try {
    const decoded = Buffer.from(name, "latin1").toString("utf8");
    if (/[ÐÑÒÓ]/.test(name) || /[А-Яа-яӘәІіҢңҒғҮүҰұҚқӨөҺһ]/.test(decoded)) {
      return decoded;
    }
  } catch {
    // Keep the original name if the browser already sent valid UTF-8.
  }
  return name;
}

function encodePathSegment(value) {
  return encodeURIComponent(String(value || "document")).replace(/%20/g, "+");
}

function contentTypeForFileName(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  const types = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xml": "application/xml; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png"
  };
  return types[ext] || "application/octet-stream";
}

function contentDisposition(mode, fileName) {
  const fallback = String(fileName || "document").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "");
  return `${mode}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName || "document")}`;
}

app.get("/uploads/:storedName/:fileName", async (req, res, next) => {
  try {
    const storedName = path.basename(req.params.storedName);
    const fileName = path.basename(req.params.fileName || storedName);
    const target = path.resolve(uploadDir, storedName);
    if (!target.startsWith(`${uploadDir}${path.sep}`)) {
      return res.status(400).json({ detail: "Invalid file path" });
    }
    await fs.promises.access(target);
    const disposition = req.query.download ? "attachment" : "inline";
    res.setHeader("Content-Type", contentTypeForFileName(fileName));
    res.setHeader("Content-Disposition", contentDisposition(disposition, fileName));
    res.sendFile(target);
  } catch (error) {
    next(error);
  }
});

app.use("/uploads", express.static(uploadDir));

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 25 * 1024 * 1024 }
});

const roles = {
  executor_engineer: {
    label: "Исполнитель / Полевой специалист",
    permissions: [
      "executor:profile:read",
      "executor:objects:read",
      "executor:objects:submit",
      "executor:equipment:submit",
      "executor:inspections:create",
      "executor:reports:upload",
      "executor:documents:read"
    ]
  },
  executor_expert: {
    label: "Эксперт / Начальник лаборатории",
    permissions: [
      "executor:profile:read",
      "executor:objects:read",
      "executor:objects:submit",
      "executor:equipment:submit",
      "executor:inspections:read",
      "executor:inspections:create",
      "executor:reports:upload",
      "executor:reports:submit",
      "executor:conclusions:upload",
      "executor:conclusions:submit",
      "executor:documents:read"
    ]
  }
};

const requestStatuses = {
  draft: "Черновик",
  in_progress: "В работе",
  data_collected: "Данные собраны",
  protocol_review: "Протокол на проверке",
  protocol_returned: "Протокол возвращен",
  protocol_signed: "Протокол подписан",
  conclusion_draft: "Заключение формируется",
  conclusion_signed: "Заключение подписано",
  sent_to_customer: "Отправлено Заказчику",
  returned_by_customer: "Возвращено Заказчиком",
  accepted_by_customer: "Принято Заказчиком",
  completed: "Завершено"
};

const customerNotificationStatusLabels = {
  new: "Новое",
  read: "Прочитано",
  in_progress: "В работе",
  waiting_documents: "Ожидает документы",
  waiting_response: "Ожидает ответа",
  sent_to_committee: "Передано",
  needs_revision: "Требует доработки",
  completed: "Подтверждено",
  overdue: "Просрочено",
  acknowledged: "Подтверждено",
  closed: "Закрыто"
};

const customerResponseRequestStatuses = {
  acknowledged: "accepted_by_customer",
  closed: "accepted_by_customer",
  completed: "accepted_by_customer",
  needs_revision: "returned_by_customer"
};

const protocolStatuses = {
  draft: "Черновик",
  review: "На проверке",
  returned: "Возвращен на доработку",
  approved: "Утвержден",
  signed: "Подписан"
};

const conclusionStatuses = {
  draft: "Черновик",
  editing: "На редактировании",
  signed: "Подписано",
  sent_to_customer: "Отправлено Заказчику",
  returned_by_customer: "Возвращено Заказчиком",
  accepted_by_customer: "Принято Заказчиком"
};

function nowIso() {
  return new Date().toISOString();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function newId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function numberFor(prefix, count) {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(count + 1).padStart(4, "0")}`;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 32, "sha256").toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, encoded) {
  if (!encoded || !encoded.includes(":")) return false;
  const [salt, stored] = encoded.split(":");
  const actual = crypto.pbkdf2Sync(String(password), salt, 120000, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(stored, "hex"), Buffer.from(actual, "hex"));
}

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

function signToken(userId) {
  const payload = base64url(JSON.stringify({ sub: userId, exp: Date.now() + 12 * 60 * 60 * 1000 }));
  const signature = crypto.createHmac("sha256", authSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyToken(token) {
  const [payload, signature] = String(token || "").split(".");
  if (!payload || !signature) return null;
  const expected = crypto.createHmac("sha256", authSecret).update(payload).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!parsed.exp || parsed.exp < Date.now()) return null;
  return parsed;
}

function publicUser(user) {
  const role = roles[user.role] || roles.executor_engineer;
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    roleLabel: role.label,
    organizationId: user.organizationId,
    organizationName: user.organizationName,
    permissions: role.permissions
  };
}

function initialStore() {
  return {
    organization: null,
    organizations: [],
    users: [],
    requests: [],
    documents: [],
    notifications: [],
    audit: [],
    submissions: []
  };
}

async function ensureFiles() {
  await mkdir(dataDir, { recursive: true });
  await mkdir(uploadDir, { recursive: true });
  if (!fs.existsSync(storePath)) {
    await writeStore(initialStore());
  }
}

async function readStore() {
  await ensureFiles();
  const raw = await readFile(storePath, "utf8");
  const store = JSON.parse(raw);
  store.organization ??= null;
  store.organizations ??= [];
  if (store.organization && !store.organizations.some((item) => item.id === store.organization.id)) {
    store.organizations.unshift(store.organization);
  }
  store.users ??= [];
  store.requests ??= [];
  store.documents ??= [];
  store.notifications ??= [];
  store.audit ??= [];
  store.submissions ??= [];
  return store;
}

function normalizeOrgName(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function findOrCreateOrganization(store, organizationName) {
  const name = normalizeOrgName(organizationName);
  const existing = store.organizations.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const organization = {
    id: newId("executor-org"),
    name,
    createdAt: nowIso()
  };
  store.organizations.push(organization);
  if (!store.organization) store.organization = organization;
  return organization;
}

function getUserOrganization(store, user) {
  return (
    store.organizations.find((item) => item.id === user.organizationId) ||
    (store.organization?.id === user.organizationId ? store.organization : null) ||
    {
      id: user.organizationId,
      name: user.organizationName
    }
  );
}

function registerLocalUser(store, body, actionName) {
  assertRequired(body, ["organizationName", "fullName", "email", "password", "role"]);
  if (!roles[body.role]) {
    const error = new Error("Неизвестная роль исполнителя");
    error.status = 422;
    throw error;
  }
  if (String(body.password).length < 6) {
    const error = new Error("Пароль должен быть не короче 6 символов");
    error.status = 422;
    throw error;
  }
  const email = normalizeEmail(body.email);
  if (store.users.some((item) => item.email === email)) {
    const error = new Error("Пользователь с таким email уже зарегистрирован");
    error.status = 409;
    throw error;
  }
  const organization = findOrCreateOrganization(store, body.organizationName);
  const user = {
    id: newId("usr"),
    email,
    passwordHash: hashPassword(body.password),
    fullName: body.fullName.trim(),
    role: body.role,
    organizationId: organization.id,
    organizationName: organization.name,
    active: true,
    createdAt: nowIso()
  };
  store.users.push(user);
  store.audit.unshift({
    id: newId("aud"),
    action: actionName,
    authorName: user.fullName,
    target: user.email,
    organizationId: organization.id,
    createdAt: nowIso()
  });
  return { user, organization };
}

let storeWriteQueue = Promise.resolve();

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function replaceFileWithRetry(tmp, target) {
  let lastError = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await fs.promises.copyFile(tmp, target);
      await fs.promises.rm(tmp, { force: true });
      return;
    } catch (error) {
      lastError = error;
      if (!["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      await wait(40 * (attempt + 1));
    }
  }
  throw lastError;
}

async function writeStoreNow(store) {
  await mkdir(dataDir, { recursive: true });
  const tmp = `${storePath}.${process.pid}.${Date.now()}.${crypto.randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  try {
    await replaceFileWithRetry(tmp, storePath);
  } catch (error) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
}

async function writeStore(store) {
  const write = storeWriteQueue.then(() => writeStoreNow(store));
  storeWriteQueue = write.catch(() => {});
  return write;
}

function actorName(user) {
  return user?.fullName || user?.email || "Система";
}

function addHistory(request, user, action, details = "") {
  request.history ??= [];
  request.history.unshift({
    id: newId("hist"),
    action,
    details,
    authorId: user?.id || "system",
    authorName: actorName(user),
    createdAt: nowIso()
  });
}

function addNotification(store, request, eventType, title, body, targetRoles = []) {
  store.notifications.unshift({
    id: newId("ntf"),
    eventType,
    requestId: request?.id || null,
    requestNumber: request?.number || null,
    title,
    body,
    targetRoles,
    readBy: [],
    createdAt: nowIso()
  });
}

function visibleRequests(store, user) {
  if (user.role === "executor_expert") {
    return store.requests.filter((item) => item.organizationId === user.organizationId);
  }
  return store.requests.filter(
    (item) => item.organizationId === user.organizationId && item.responsibleUserId === user.id
  );
}

function getRequestOrFail(store, id, user) {
  const request = store.requests.find((item) => item.id === id);
  if (!request || request.organizationId !== user.organizationId) {
    const error = new Error("Работа не найдена");
    error.status = 404;
    throw error;
  }
  if (user.role !== "executor_expert" && request.responsibleUserId !== user.id) {
    const error = new Error("Нет доступа к работе другой организации или другого исполнителя");
    error.status = 403;
    throw error;
  }
  return request;
}

function requireExpert(user) {
  if (user.role !== "executor_expert") {
    const error = new Error("Действие доступно только роли Эксперт / Начальник лаборатории");
    error.status = 403;
    throw error;
  }
}

function requireFieldOrExpert(user) {
  if (!["executor_engineer", "executor_expert"].includes(user.role)) {
    const error = new Error("Нет прав на действие");
    error.status = 403;
    throw error;
  }
}

function riskLevel(value) {
  const score = Number(value || 0);
  if (score <= 30) return "green";
  if (score <= 70) return "yellow";
  return "red";
}

function riskLabel(value) {
  return { green: "green", yellow: "yellow", red: "red" }[riskLevel(value)];
}

function parseNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeBin(value) {
  return String(value || "").replace(/\D/g, "");
}

function validateGeoRange(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return "объект имеет координаты latitude и longitude";
  }
  if (lat < -90 || lat > 90) {
    return "широта latitude должна быть в диапазоне от -90 до 90";
  }
  if (lon < -180 || lon > 180) {
    return "долгота longitude должна быть в диапазоне от -180 до 180";
  }
  return null;
}

function assertRequired(body, fields) {
  const missing = fields.filter((field) => !String(body[field] ?? "").trim());
  if (missing.length) {
    const error = new Error(`Заполните обязательные поля: ${missing.join(", ")}`);
    error.status = 422;
    throw error;
  }
}

function requestSummary(request) {
  return {
    ...request,
    statusLabel: requestStatuses[request.status] || request.status,
    customerResponseStatusLabel:
      customerNotificationStatusLabels[request.customerResponseStatus] || request.customerResponseStatus || "",
    protocolStatusLabel: protocolStatuses[request.protocol?.status] || request.protocol?.status || "Не создан",
    conclusionStatusLabel:
      conclusionStatuses[request.conclusion?.status] || request.conclusion?.status || "Не создан",
    riskLevel: riskLabel(request.conclusion?.riskIndex ?? request.riskIndex ?? 0)
  };
}

function customerResponseDetails(notification) {
  const response = notification?.response || {};
  const responseDocuments = Array.isArray(response.documents)
    ? response.documents
    : Array.isArray(notification?.responseDocuments)
      ? notification.responseDocuments
      : [];
  return {
    hasResponse: Boolean(notification?.response),
    status: notification?.status || "",
    statusLabel: customerNotificationStatusLabels[notification?.status] || notification?.status || "",
    text: response.responseText || "",
    comment: response.comment || "",
    documentIds: Array.isArray(response.documentIds) ? response.documentIds : [],
    documents: responseDocuments,
    completedActions: Array.isArray(response.completedActions) ? response.completedActions : [],
    authorId: response.authorId || "",
    authorName: response.authorName || "",
    createdAt: response.createdAt || notification?.acknowledgedAt || notification?.updatedAt || nowIso()
  };
}

function applyCustomerNotificationResponse(store, request, notification) {
  if (!notification?.id) return false;
  const response = customerResponseDetails(notification);
  const previousStatus = request.customerResponseStatus || "";
  const previousAt = request.customerResponseAt || "";
  const responseAt = response.createdAt || nowIso();
  const changed = previousStatus !== response.status || previousAt !== responseAt;

  request.customerNotificationId = notification.id || request.customerNotificationId || "";
  request.customerNotificationNumber = notification.number || request.customerNotificationNumber || "";
  request.customerApplicationId = notification.applicationId || request.customerApplicationId || "";
  request.customerApplicationNumber = notification.applicationNumber || request.customerApplicationNumber || "";
  if (!response.hasResponse) {
    const hadResponse = Boolean(request.customerResponseStatus);
    request.customerResponseStatus = "";
    request.customerResponseStatusLabel = "";
    request.customerResponseText = "";
    request.customerResponseComment = "";
    request.customerResponseDocumentIds = [];
    request.customerResponseDocuments = [];
    request.customerResponseCompletedActions = [];
    request.customerResponseAuthorId = "";
    request.customerResponseAuthorName = "";
    request.customerResponseAt = "";
    request.customerResponseSyncedAt = nowIso();
    if (hadResponse) updateTimestamps(request);
    return hadResponse;
  }

  request.customerResponseStatus = response.status;
  request.customerResponseStatusLabel = response.statusLabel;
  request.customerResponseText = response.text;
  request.customerResponseComment = response.comment;
  request.customerResponseDocumentIds = response.documentIds;
  request.customerResponseDocuments = response.documents;
  request.customerResponseCompletedActions = response.completedActions;
  request.customerResponseAuthorId = response.authorId;
  request.customerResponseAuthorName = response.authorName;
  request.customerResponseAt = responseAt;
  request.customerResponseSyncedAt = nowIso();

  const mappedStatus = customerResponseRequestStatuses[response.status];
  if (mappedStatus && request.status !== "completed") {
    request.status = mappedStatus;
    if (request.conclusion && mappedStatus === "accepted_by_customer") {
      request.conclusion.status = "accepted_by_customer";
      request.conclusion.customerStatus = "accepted";
    }
    if (request.conclusion && mappedStatus === "returned_by_customer") {
      request.conclusion.status = "returned_by_customer";
      request.conclusion.customerStatus = "returned";
    }
  }

  for (const document of response.documents) {
    if (!document?.id) continue;
    const existing = store.documents.find((item) => item.id === document.id);
    const documentUrl = String(document.url || "");
    const payload = {
      id: document.id,
      requestId: request.id,
      documentType: document.documentType || "customer_response",
      linkedType: "customer_response",
      linkedId: notification.id,
      fileName: document.fileName || document.id,
      storedName: document.storedName || document.fileName || document.id,
      size: Number(document.size || 0),
      mimeType: document.mimeType || "",
      status: document.status || response.status || "uploaded",
      version: 1,
      uploadedBy: document.uploadedByName || response.authorName || "Заказчик",
      uploadedAt: document.uploadedAt || responseAt,
      url: documentUrl.startsWith("/") ? `${epbBackendUrl}${documentUrl}` : documentUrl,
      source: "customer_response"
    };
    if (existing) Object.assign(existing, payload);
    else store.documents.unshift(payload);
  }

  if (changed) {
    updateTimestamps(request);
    addHistory(
      request,
      null,
      `Ответ заказчика: ${response.statusLabel || response.status}`,
      response.comment || response.text || notification.number || ""
    );
    addNotification(
      store,
      request,
      "customer.notification.response",
      "Заказчик обновил статус",
      `${request.number}: ${response.statusLabel || response.status}`,
      ["executor_engineer", "executor_expert"]
    );
  }

  return changed;
}

async function syncCustomerResponses(store, requests) {
  if (!integrationApiKey) return false;
  let changed = false;
  const targets = requests.filter((request) => request.customerNotificationId);
  for (const request of targets) {
    try {
      const notification = await callEpbGet(
        `/api/v1/integrations/customer-notifications/${encodeURIComponent(request.customerNotificationId)}`
      );
      if (applyCustomerNotificationResponse(store, request, notification)) changed = true;
    } catch {
      // The executor cabinet must keep working even if the common backend is temporarily unavailable.
    }
  }
  return changed;
}

function updateTimestamps(entity) {
  entity.updatedAt = nowIso();
}

function createBaseRequest(store, body, user) {
  const createdAt = nowIso();
  const objectId = body.objectId?.trim() || newId("obj-executor");
  const request = {
    id: newId("req"),
    number: numberFor("REQ", store.requests.length),
    objectId,
    inspectionId: newId("insp-executor"),
    organizationId: user.organizationId,
    organizationName: user.organizationName,
    responsibleUserId: user.id,
    responsibleName: user.fullName,
    customerName: body.customerName?.trim() || "",
    customerId: body.customerId?.trim() || newId("org-owner"),
    customerBin: normalizeBin(body.customerBin),
    contractNumber: body.contractNumber?.trim() || "",
    contractDocumentId: body.contractDocumentId || "",
    objectName: body.objectName?.trim() || "",
    objectType: body.objectType || "equipment",
    objectAddress: body.objectAddress?.trim() || "",
    regionId: String(body.regionId || "").trim(),
    regionName: body.regionName?.trim() || "",
    latitude: parseNumber(body.latitude),
    longitude: parseNumber(body.longitude),
    controlMethod: body.controlMethod?.trim() || "",
    inspectionBasis: body.inspectionBasis?.trim() || "",
    inspectionDate: body.inspectionDate || todayIso(),
    comment: body.comment?.trim() || "",
    riskIndex: parseNumber(body.riskIndex) ?? 0,
    status: body.status === "draft" ? "draft" : "in_progress",
    equipment: [],
    prescriptions: [],
    workCard: {
      status: "draft",
      conditions: "",
      instrument: "",
      instrumentNumber: "",
      calibrationDate: "",
      controlPoints: "",
      measurements: [],
      defects: [],
      photos: [],
      comments: "",
      preliminaryConclusion: "",
      filledAt: null
    },
    protocol: null,
    conclusion: null,
    comments: [],
    documents: [],
    submissions: [],
    history: [],
    createdAt,
    updatedAt: createdAt
  };
  addHistory(request, user, "Начало работы", "Работа создана в кабинете исполнителя");
  return request;
}

function validateObjectPayload(request, finalOnly = false) {
  const errors = [];
  if (!request.objectId) errors.push("objectId должен быть стабильным");
  if (!request.customerBin) errors.push("укажите БИН заказчика");
  if (!request.objectName) errors.push("объект имеет name");
  if (!request.regionId || !request.regionName) errors.push("объект имеет regionId и regionName");
  const geoError = validateGeoRange(request.latitude, request.longitude);
  if (geoError) errors.push(geoError);
  const riskIndex = Number(request.conclusion?.riskIndex ?? request.riskIndex);
  if (!Number.isFinite(riskIndex) || riskIndex < 0 || riskIndex > 100) {
    errors.push("riskIndex находится в диапазоне 0-100");
  }
  const criticalDefect = request.workCard?.defects?.some((defect) =>
    ["high", "critical"].includes(defect.criticality)
  );
  if (criticalDefect && riskIndex < 71) {
    errors.push("если есть критичные нарушения, riskIndex должен быть >= 71");
  }
  if (request.conclusion?.result === "safe" && riskIndex > 30) {
    errors.push("если все безопасно, riskIndex должен быть <= 30");
  }
  if (finalOnly) {
    if (request.protocol?.status !== "signed") errors.push("протокол должен быть подписан");
    if (request.conclusion?.status !== "signed" && request.conclusion?.status !== "sent_to_customer" && request.conclusion?.status !== "accepted_by_customer") {
      errors.push("заключение должно быть подписано");
    }
  }
  return errors;
}

function buildObjectPayload(request) {
  const riskIndex = Number(request.conclusion?.riskIndex ?? request.riskIndex ?? 0);
  return {
    id: request.objectId,
    type: request.objectType || "equipment",
    name: request.objectName,
    regionId: request.regionId,
    regionName: request.regionName,
    ownerId: request.customerId,
    ownerName: request.customerName,
    ownerBin: request.customerBin,
    geo: {
      latitude: Number(request.latitude),
      longitude: Number(request.longitude)
    },
    riskIndex,
    personnelCount: Number(request.personnelCount || 0),
    lastInspectionDate: request.inspectionDate,
    hierarchy: {
      companyId: request.customerId,
      companyName: request.customerName,
      companyBin: request.customerBin || undefined,
      productionSiteId: request.productionSiteId || undefined,
      productionSiteName: request.productionSiteName || undefined,
      workshopId: request.workshopId || undefined,
      workshopName: request.workshopName || undefined,
      equipmentId: request.equipment?.[0]?.id,
      equipmentName: request.equipment?.[0]?.name
    },
    riskReasons: [
      ...(request.workCard?.defects || []).map((defect) => defect.description || defect.type).filter(Boolean),
      request.conclusion?.summary
    ].filter(Boolean)
  };
}

function buildInspectionPayload(request) {
  return {
    id: request.inspectionId,
    objectId: request.objectId,
    inspectorId: request.responsibleUserId,
    inspectorName: request.responsibleName,
    plannedDate: request.inspectionDate,
    scheduledEnd: request.scheduledEnd || request.inspectionDate,
    status: request.protocol?.status === "signed" ? "completed" : "in_progress",
    trigger: "scheduled",
    priority: Number(request.conclusion?.riskIndex ?? request.riskIndex ?? 0) >= 71 ? "critical" : "normal",
    localizedTarget: request.equipment?.[0]
      ? {
          type: "equipment",
          id: request.equipment[0].id,
          name: request.equipment[0].name
        }
      : {
          type: "object",
          id: request.objectId,
          name: request.objectName
        }
  };
}

function buildDeclarationPayload(request) {
  return {
    id: request.conclusion?.documentId || newId("decl-executor"),
    objectId: request.objectId,
    status: "approved",
    submittedAt: request.conclusion?.signedAt || nowIso(),
    approvedAt: request.conclusion?.signedAt || nowIso(),
    sourceDocumentId: request.conclusion?.documentId || request.conclusion?.id
  };
}

function publicDocumentUrl(req, document) {
  const origin = `${req.protocol}://${req.get("host")}`;
  if (document.url?.startsWith("http")) return document.url;
  const storedName = document.storedName || path.basename(document.url || "");
  const fileName = decodeUploadFileName(document.fileName || storedName || "document");
  return `${origin}/uploads/${encodePathSegment(storedName)}/${encodePathSegment(fileName)}`;
}

function buildCustomerApplicationPayload(request, user, documents, req) {
  return {
    id: request.customerApplicationId || undefined,
    applicationId: request.customerApplicationId || undefined,
    executorRequestId: request.id,
    executorRequestNumber: request.number,
    executorName: user.fullName,
    executorOrganizationName: user.organizationName,
    customerBin: request.customerBin,
    customerId: request.customerId,
    customerName: request.customerName,
    objectId: request.objectId,
    objectName: request.objectName,
    objectType: request.objectType,
    objectAddress: request.objectAddress,
    regionId: request.regionId,
    regionName: request.regionName,
    geo: {
      latitude: request.latitude,
      longitude: request.longitude
    },
    contractNumber: request.contractNumber,
    inspectionDate: request.inspectionDate,
    reason: request.contractNumber
      ? `Пакет результатов и документов по договору № ${request.contractNumber}`
      : "Пакет результатов и документов от исполнителя",
    inspectionType: "executor_document_package",
    problemDescription: `${request.number}: ${request.objectName}`,
    comment: request.comment || "",
    documents: documents.map((document) => ({
      id: document.id,
      documentType: document.documentType,
      fileName: decodeUploadFileName(document.fileName),
      contractNumber: document.contractNumber,
      status: document.status === "revoked_by_executor" ? "revoked_by_executor" : "customer_review",
      revokedAt: document.revokedAt,
      revokedBy: document.revokedBy,
      uploadedAt: document.uploadedAt,
      size: document.size,
      mimeType: document.mimeType,
      url: publicDocumentUrl(req, document)
    }))
  };
}

function documentWasSent(request, document) {
  if (!document || document.status === "revoked_by_executor" || document.status === "deleted") return false;
  if (["sent_to_customer", "customer_review", "accepted_by_customer", "accepted_by_committee"].includes(document.status)) return true;
  if (!request?.customerApplicationId || document.status !== "uploaded") return false;
  const sentAt = document.sentAt || request.lastSentToCustomerAt || request.sentToCustomerAt;
  if (!sentAt || !document.uploadedAt) return false;
  return new Date(document.uploadedAt).getTime() <= new Date(sentAt).getTime();
}

async function syncCustomerApplication(req, request) {
  const documents = req.store.documents.filter((item) => item.requestId === request.id && item.status !== "deleted");
  const response = await callEpb(
    "/api/v1/integrations/customer-applications/import",
    buildCustomerApplicationPayload(request, req.user, documents, req)
  );
  const application = response.items?.[0] || null;
  const notification = response.notifications?.[0] || null;
  request.status = "sent_to_customer";
  request.customerApplicationId = application?.id || request.customerApplicationId || "";
  request.customerApplicationNumber = application?.number || request.customerApplicationNumber || "";
  request.customerNotificationId = request.customerNotificationId || notification?.id || "";
  request.customerNotificationNumber = request.customerNotificationNumber || notification?.number || "";
  request.sentToCustomerAt ||= nowIso();
  request.lastSentToCustomerAt = nowIso();
  updateTimestamps(request);
  return { response, application, notification };
}

async function callEpb(pathname, payload, options = {}) {
  if (!integrationApiKey) {
    const error = new Error("EPB_INTEGRATION_API_KEY не настроен на server-side платформы исполнителя");
    error.status = 500;
    throw error;
  }
  const method = options.method || "POST";
  const headers = {
    "X-API-Key": integrationApiKey
  };
  const init = { method, headers };
  if (payload !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(payload);
  }
  const response = await fetch(`${epbBackendUrl}${pathname}`, {
    ...init
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!response.ok) {
    const message = Array.isArray(data?.detail)
      ? data.detail.map((item) => item.msg || JSON.stringify(item)).join("; ")
      : data?.detail || `EPB backend вернул ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = data;
    throw error;
  }
  return data;
}

async function callEpbGet(pathname) {
  return callEpb(pathname, undefined, { method: "GET" });
}

async function loadCustomerOrganizationByBin(binValue) {
  const normalized = normalizeBin(binValue);
  if (normalized.length !== 12) {
    const error = new Error("БИН заказчика должен содержать 12 цифр");
    error.status = 422;
    throw error;
  }
  try {
    return await callEpbGet(`/api/v1/customer/organizations/by-bin/${encodeURIComponent(normalized)}`);
  } catch (error) {
    if (error.status === 404) {
      error.message = "Компания с таким БИН не найдена в платформе заказчика";
    }
    throw error;
  }
}

async function requireAuth(req, res, next) {
  try {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const payload = verifyToken(token);
    if (!payload) return res.status(401).json({ detail: "Требуется вход в систему" });
    const store = await readStore();
    const user = store.users.find((item) => item.id === payload.sub && item.active !== false);
    if (!user) return res.status(401).json({ detail: "Пользователь не найден или отключен" });
    req.store = store;
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

function asyncRoute(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  };
}

app.get("/api/bootstrap/status", asyncRoute(async (_req, res) => {
  const store = await readStore();
  res.json({
    hasUsers: store.users.length > 0,
    needsSetup: store.users.length === 0,
    hasOrganization: Boolean(store.organization || store.organizations.length),
    organizationsCount: store.organizations.length,
    roles
  });
}));

app.post("/api/bootstrap/setup", asyncRoute(async (req, res) => {
  const store = await readStore();
  if (store.users.length > 0) return res.status(409).json({ detail: "Первичная настройка уже выполнена" });
  const { user, organization } = registerLocalUser(store, req.body, "Первичная настройка");
  await writeStore(store);
  res.status(201).json({ token: signToken(user.id), user: publicUser(user), organization, roles });
}));

app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const store = await readStore();
  const { user, organization } = registerLocalUser(store, req.body, "Самостоятельная регистрация");
  await writeStore(store);
  res.status(201).json({ token: signToken(user.id), user: publicUser(user), organization, roles });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const store = await readStore();
  const email = normalizeEmail(req.body.email);
  const user = store.users.find((item) => item.email === email && item.active !== false);
  if (!user || !verifyPassword(req.body.password, user.passwordHash)) {
    return res.status(401).json({ detail: "Неверный логин или пароль" });
  }
  res.json({ token: signToken(user.id), user: publicUser(user), organization: getUserOrganization(store, user), roles });
}));

app.get("/api/auth/me", requireAuth, asyncRoute(async (req, res) => {
  res.json({ user: publicUser(req.user), organization: getUserOrganization(req.store, req.user), roles });
}));

app.post("/api/auth/logout", requireAuth, asyncRoute(async (_req, res) => {
  res.json({ ok: true });
}));

app.get("/api/dashboard", requireAuth, asyncRoute(async (req, res) => {
  const requests = visibleRequests(req.store, req.user);
  if (await syncCustomerResponses(req.store, requests)) {
    await writeStore(req.store);
  }
  const unreadNotifications = req.store.notifications.filter(
    (item) =>
      (!item.targetRoles?.length || item.targetRoles.includes(req.user.role)) &&
      !item.readBy?.includes(req.user.id)
  );
  res.json({
    stats: {
      total: requests.length,
      inProgress: requests.filter((item) => ["in_progress", "data_collected"].includes(item.status)).length,
      workCardDrafts: requests.filter((item) => item.workCard?.status === "draft").length,
      protocolReturned: requests.filter((item) => item.protocol?.status === "returned").length,
      protocolsOnReview: requests.filter((item) => item.protocol?.status === "review").length,
      conclusionsInWork: requests.filter((item) => ["draft", "editing"].includes(item.conclusion?.status)).length,
      documentsToSign: requests.filter((item) => item.protocol?.status === "approved" || item.conclusion?.status === "editing").length,
      sentToCustomer: requests.filter((item) => item.status === "sent_to_customer").length,
      returnedByCustomer: requests.filter((item) => item.status === "returned_by_customer").length,
      unread: unreadNotifications.length
    },
    recentRequests: requests.slice(0, 6).map(requestSummary),
    notifications: unreadNotifications.slice(0, 5)
  });
}));

app.get("/api/customer-organizations/search", requireAuth, asyncRoute(async (req, res) => {
  const query = String(req.query.query || "").trim();
  if (!query) return res.json({ items: [], total: 0 });
  const data = await callEpbGet(`/api/v1/customer/organizations/search?query=${encodeURIComponent(query)}`);
  res.json(data);
}));

app.get("/api/customer-organizations/by-bin/:bin", requireAuth, asyncRoute(async (req, res) => {
  const data = await loadCustomerOrganizationByBin(req.params.bin);
  res.json(data);
}));

app.get("/api/requests", requireAuth, asyncRoute(async (req, res) => {
  const visible = visibleRequests(req.store, req.user);
  if (await syncCustomerResponses(req.store, visible)) {
    await writeStore(req.store);
  }
  let requests = visible;
  const { status, query, method } = req.query;
  if (status) requests = requests.filter((item) => item.status === status);
  if (method) requests = requests.filter((item) => item.controlMethod === method);
  if (query) {
    const needle = String(query).toLowerCase();
    requests = requests.filter((item) =>
      [item.number, item.customerName, item.objectName, item.controlMethod, item.responsibleName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    );
  }
  res.json({
    items: requests.map(requestSummary),
    total: requests.length,
    statuses: requestStatuses
  });
}));

app.post("/api/requests", requireAuth, asyncRoute(async (req, res) => {
  requireFieldOrExpert(req.user);
  assertRequired(req.body, [
    "customerBin",
    "customerName",
    "objectName",
    "objectType",
    "objectAddress",
    "inspectionDate"
  ]);
  const customerOrganization = await loadCustomerOrganizationByBin(req.body.customerBin);
  const body = {
    ...req.body,
    customerBin: customerOrganization.bin,
    customerId: customerOrganization.id,
    customerName: customerOrganization.name
  };
  if (String(req.body.latitude ?? "").trim() || String(req.body.longitude ?? "").trim()) {
    const geoError = validateGeoRange(req.body.latitude, req.body.longitude);
    if (geoError) return res.status(422).json({ detail: geoError });
  }
  const request = createBaseRequest(req.store, body, req.user);
  req.store.requests.unshift(request);
  addNotification(
    req.store,
    request,
    "request.created",
    "Начата новая работа",
    `${request.number}: ${request.objectName}`,
    ["executor_expert"]
  );
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

app.get("/api/requests/:id", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (await syncCustomerResponses(req.store, [request])) {
    await writeStore(req.store);
  }
  res.json(requestSummary(request));
}));

app.put("/api/requests/:id", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.status === "completed") return res.status(409).json({ detail: "Завершенную работу нельзя редактировать" });
  const editable = [
    "customerBin",
    "customerName",
    "customerId",
    "contractNumber",
    "contractDocumentId",
    "objectName",
    "objectType",
    "objectAddress",
    "regionId",
    "regionName",
    "latitude",
    "longitude",
    "controlMethod",
    "inspectionBasis",
    "inspectionDate",
    "comment",
    "riskIndex",
    "personnelCount",
    "productionSiteId",
    "productionSiteName",
    "workshopId",
    "workshopName"
  ];
  for (const key of editable) {
    if (key in req.body) request[key] = key.includes("latitude") || key.includes("longitude") || key === "riskIndex" || key === "personnelCount"
      ? parseNumber(req.body[key])
      : req.body[key];
  }
  if ("customerBin" in req.body && String(req.body.customerBin || "").trim()) {
    const customerOrganization = await loadCustomerOrganizationByBin(req.body.customerBin);
    request.customerBin = customerOrganization.bin;
    request.customerId = customerOrganization.id;
    request.customerName = customerOrganization.name;
  }
  if ((request.latitude !== null && request.latitude !== undefined) || (request.longitude !== null && request.longitude !== undefined)) {
    const geoError = validateGeoRange(request.latitude, request.longitude);
    if (geoError) return res.status(422).json({ detail: geoError });
  }
  updateTimestamps(request);
  addHistory(request, req.user, "Изменение работы", "Обновлены основные данные");
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/equipment", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  assertRequired(req.body, ["name", "type", "criticality"]);
  const equipment = {
    id: req.body.id?.trim() || newId("eq"),
    objectId: request.objectId,
    name: req.body.name.trim(),
    type: req.body.type.trim(),
    criticality: req.body.criticality,
    riskIndex: parseNumber(req.body.riskIndex),
    technicalState: req.body.technicalState?.trim() || "",
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  request.equipment ??= [];
  request.equipment.push(equipment);
  updateTimestamps(request);
  addHistory(request, req.user, "Добавление оборудования", equipment.name);
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

app.delete("/api/requests/:id/equipment/:equipmentId", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  request.equipment = (request.equipment || []).filter((item) => item.id !== req.params.equipmentId);
  updateTimestamps(request);
  addHistory(request, req.user, "Удаление оборудования", req.params.equipmentId);
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.put("/api/requests/:id/work-card", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.protocol?.status === "signed") {
    return res.status(409).json({ detail: "Рабочую карту нельзя редактировать после подписания протокола" });
  }
  request.workCard = {
    ...request.workCard,
    ...req.body,
    measurements: Array.isArray(req.body.measurements) ? req.body.measurements : request.workCard.measurements || [],
    defects: Array.isArray(req.body.defects) ? req.body.defects : request.workCard.defects || [],
    photos: Array.isArray(req.body.photos) ? req.body.photos : request.workCard.photos || [],
    status: request.workCard?.status || "draft",
    updatedAt: nowIso()
  };
  updateTimestamps(request);
  addHistory(request, req.user, "Сохранение рабочей карты", "Черновик рабочей карты обновлен");
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/work-card/submit", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  const card = request.workCard || {};
  const required = ["conditions", "instrument", "instrumentNumber", "calibrationDate", "controlPoints", "preliminaryConclusion"];
  const missing = required.filter((field) => !String(card[field] || "").trim());
  if (missing.length || !card.measurements?.length) {
    return res.status(422).json({ detail: "Заполните обязательные поля рабочей карты и добавьте хотя бы один замер" });
  }
  card.status = "submitted";
  card.filledAt = nowIso();
  request.status = "data_collected";
  updateTimestamps(request);
  addHistory(request, req.user, "Рабочая карта отправлена", "Данные собраны для формирования протокола");
  addNotification(
    req.store,
    request,
    "workcard.submitted",
    "Рабочая карта готова",
    `${request.number}: можно формировать протокол`,
    ["executor_engineer", "executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/protocol/generate", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.workCard?.status !== "submitted") {
    return res.status(409).json({ detail: "Сначала отправьте рабочую карту на формирование протокола" });
  }
  if (request.protocol?.status === "signed") {
    return res.status(409).json({ detail: "Подписанный протокол нельзя перегенерировать" });
  }
  request.protocol = {
    id: request.protocol?.id || newId("prot"),
    number: request.protocol?.number || numberFor("PROT", req.store.requests.filter((item) => item.protocol).length),
    status: "draft",
    version: request.protocol ? request.protocol.version + 1 : 1,
    conclusion: request.workCard.preliminaryConclusion || "",
    reviewerComment: "",
    signedAt: null,
    signedBy: null,
    createdAt: request.protocol?.createdAt || nowIso(),
    updatedAt: nowIso()
  };
  request.status = "data_collected";
  updateTimestamps(request);
  addHistory(request, req.user, "Формирование протокола", request.protocol.number);
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

app.put("/api/requests/:id/protocol", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.protocol) return res.status(404).json({ detail: "Протокол не создан" });
  if (request.protocol.status === "signed") return res.status(409).json({ detail: "Подписанный протокол нельзя редактировать" });
  request.protocol.conclusion = req.body.conclusion ?? request.protocol.conclusion;
  request.protocol.updatedAt = nowIso();
  addHistory(request, req.user, "Редактирование протокола", request.protocol.number);
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/protocol/submit", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.protocol) return res.status(404).json({ detail: "Протокол не создан" });
  if (request.protocol.status === "signed") return res.status(409).json({ detail: "Протокол уже подписан" });
  request.protocol.status = "review";
  request.status = "protocol_review";
  request.protocol.updatedAt = nowIso();
  addHistory(request, req.user, "Протокол отправлен на проверку", request.protocol.number);
  addNotification(
    req.store,
    request,
    "protocol.submitted",
    "Протокол на проверке",
    `${request.number}: ${request.protocol.number}`,
    ["executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/protocol/reject", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.protocol) return res.status(404).json({ detail: "Протокол не создан" });
  assertRequired(req.body, ["comment"]);
  request.protocol.status = "returned";
  request.protocol.reviewerComment = req.body.comment.trim();
  request.status = "protocol_returned";
  request.comments.unshift({
    id: newId("cmt"),
    author: req.user.fullName,
    authorRole: roles[req.user.role].label,
    text: req.body.comment.trim(),
    linkedDocument: request.protocol.number,
    status: "new",
    createdAt: nowIso()
  });
  addHistory(request, req.user, "Протокол возвращен", req.body.comment.trim());
  addNotification(
    req.store,
    request,
    "protocol.returned",
    "Протокол возвращен на доработку",
    `${request.number}: ${req.body.comment.trim()}`,
    ["executor_engineer"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/protocol/approve", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.protocol) return res.status(404).json({ detail: "Протокол не создан" });
  request.protocol.status = "approved";
  request.protocol.updatedAt = nowIso();
  addHistory(request, req.user, "Протокол утвержден", request.protocol.number);
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/protocol/sign", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.protocol) return res.status(404).json({ detail: "Протокол не создан" });
  if (request.protocol.status !== "approved") {
    return res.status(409).json({ detail: "Подписать можно только утвержденный протокол" });
  }
  request.protocol.status = "signed";
  request.protocol.signedAt = nowIso();
  request.protocol.signedBy = req.user.fullName;
  request.status = "protocol_signed";
  addHistory(request, req.user, "Протокол подписан", request.protocol.number);
  addNotification(
    req.store,
    request,
    "protocol.signed",
    "Протокол подписан",
    `${request.number}: можно формировать заключение`,
    ["executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/conclusion/generate", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.protocol?.status !== "signed") {
    return res.status(409).json({ detail: "Заключение формируется после подписания протокола" });
  }
  if (request.conclusion?.status === "signed") {
    return res.status(409).json({ detail: "Подписанное заключение нельзя перегенерировать без новой версии" });
  }
  const riskIndex = parseNumber(req.body.riskIndex) ?? request.riskIndex ?? 0;
  request.conclusion = {
    id: request.conclusion?.id || newId("conc"),
    documentId: request.conclusion?.documentId || newId("doc-expert"),
    number: request.conclusion?.number || numberFor("EXP", req.store.requests.filter((item) => item.conclusion).length),
    status: "editing",
    version: request.conclusion ? request.conclusion.version + 1 : 1,
    issuedAt: todayIso(),
    validUntil: req.body.validUntil || "",
    result: req.body.result || "attention_required",
    riskIndex,
    riskLevel: riskLevel(riskIndex),
    summary: req.body.summary || request.workCard?.preliminaryConclusion || "",
    usedDocuments: req.body.usedDocuments || request.protocol?.number || "",
    surveyResults: req.body.surveyResults || "",
    defectsSummary: req.body.defectsSummary || (request.workCard?.defects || []).map((item) => item.description || item.type).join("; "),
    finalConclusion: req.body.finalConclusion || "",
    recommendations: req.body.recommendations || "",
    nextInspectionDate: req.body.nextInspectionDate || "",
    signedAt: null,
    signedBy: null,
    sentAt: null,
    customerStatus: null,
    createdAt: request.conclusion?.createdAt || nowIso(),
    updatedAt: nowIso()
  };
  request.status = "conclusion_draft";
  updateTimestamps(request);
  addHistory(request, req.user, "Формирование заключения", request.conclusion.number);
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

app.put("/api/requests/:id/conclusion", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.conclusion) return res.status(404).json({ detail: "Заключение не создано" });
  if (["signed", "sent_to_customer", "accepted_by_customer"].includes(request.conclusion.status)) {
    return res.status(409).json({ detail: "Подписанное заключение нельзя редактировать без новой версии" });
  }
  const editable = [
    "issuedAt",
    "validUntil",
    "result",
    "riskIndex",
    "summary",
    "usedDocuments",
    "surveyResults",
    "defectsSummary",
    "finalConclusion",
    "recommendations",
    "nextInspectionDate"
  ];
  for (const key of editable) {
    if (key in req.body) request.conclusion[key] = key === "riskIndex" ? parseNumber(req.body[key]) : req.body[key];
  }
  request.conclusion.riskLevel = riskLevel(request.conclusion.riskIndex);
  request.conclusion.updatedAt = nowIso();
  updateTimestamps(request);
  addHistory(request, req.user, "Редактирование заключения", request.conclusion.number);
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/conclusion/sign", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.conclusion) return res.status(404).json({ detail: "Заключение не создано" });
  const required = ["summary", "usedDocuments", "surveyResults", "finalConclusion", "recommendations", "nextInspectionDate"];
  const missing = required.filter((field) => !String(request.conclusion[field] || "").trim());
  if (missing.length) return res.status(422).json({ detail: `Заполните поля заключения: ${missing.join(", ")}` });
  const errors = validateObjectPayload(request, false);
  if (errors.length) return res.status(422).json({ detail: errors });
  request.conclusion.status = "signed";
  request.conclusion.signedAt = nowIso();
  request.conclusion.signedBy = req.user.fullName;
  request.status = "conclusion_signed";
  request.riskIndex = Number(request.conclusion.riskIndex);
  addHistory(request, req.user, "Заключение подписано", request.conclusion.number);
  addNotification(
    req.store,
    request,
    "conclusion.signed",
    "Заключение подписано",
    `${request.number}: комплект можно отправлять заказчику`,
    ["executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/conclusion/send-to-customer", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.conclusion?.status !== "signed") {
    return res.status(409).json({ detail: "Отправить можно только подписанное заключение" });
  }
  request.conclusion.status = "sent_to_customer";
  request.conclusion.sentAt = nowIso();
  request.status = "sent_to_customer";
  addHistory(request, req.user, "Документы отправлены заказчику", request.conclusion.number);
  addNotification(
    req.store,
    request,
    "documents.sent",
    "Документы отправлены заказчику",
    request.number,
    ["executor_engineer", "executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/conclusion/customer-status", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!["accepted", "returned"].includes(req.body.status)) {
    return res.status(422).json({ detail: "Статус Заказчика должен быть accepted или returned" });
  }
  if (req.body.status === "returned" && !String(req.body.comment || "").trim()) {
    return res.status(422).json({ detail: "При возврате Заказчиком комментарий обязателен" });
  }
  if (req.body.status === "accepted") {
    request.conclusion.status = "accepted_by_customer";
    request.conclusion.customerStatus = "accepted";
    request.status = "accepted_by_customer";
    addHistory(request, req.user, "Документы приняты Заказчиком", request.conclusion.number);
  } else {
    request.conclusion.status = "returned_by_customer";
    request.conclusion.customerStatus = "returned";
    request.status = "returned_by_customer";
    request.comments.unshift({
      id: newId("cmt"),
      author: req.body.author || "Заказчик",
      authorRole: "Заказчик",
      text: req.body.comment.trim(),
      linkedDocument: request.conclusion.number,
      status: "new",
      createdAt: nowIso()
    });
    addHistory(request, req.user, "Документы возвращены Заказчиком", req.body.comment.trim());
  }
  addNotification(
    req.store,
    request,
    req.body.status === "accepted" ? "customer.accepted" : "customer.returned",
    req.body.status === "accepted" ? "Заказчик принял документы" : "Заказчик вернул документы",
    request.number,
    ["executor_engineer", "executor_expert"]
  );
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/complete", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (request.status !== "accepted_by_customer") {
    return res.status(409).json({ detail: "Закрыть можно только работу, принятую Заказчиком" });
  }
  request.status = "completed";
  addHistory(request, req.user, "Работа завершена", request.number);
  addNotification(req.store, request, "request.completed", "Работа завершена", request.number, [
    "executor_engineer",
    "executor_expert"
  ]);
  await writeStore(req.store);
  res.json(requestSummary(request));
}));

app.post("/api/requests/:id/comments", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  assertRequired(req.body, ["text"]);
  request.comments.unshift({
    id: newId("cmt"),
    author: req.user.fullName,
    authorRole: roles[req.user.role].label,
    text: req.body.text.trim(),
    linkedDocument: req.body.linkedDocument || "",
    status: req.body.status || "new",
    createdAt: nowIso()
  });
  addHistory(request, req.user, "Добавлено замечание", req.body.text.trim());
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

async function sendDocumentsToCustomerAndCommittee(req, res) {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  if (!request.customerBin || !request.customerId) {
    return res.status(422).json({ detail: "Сначала выберите заказчика по БИН" });
  }
  if (!request.objectName || !request.objectAddress) {
    return res.status(422).json({ detail: "Заполните объект и адрес объекта" });
  }
  const documents = req.store.documents.filter((item) => item.requestId === request.id && item.status !== "deleted");
  const activeDocuments = documents.filter((item) => item.status !== "revoked_by_executor");
  if (!activeDocuments.length) {
    return res.status(422).json({ detail: "Загрузите хотя бы один документ перед отправкой" });
  }

  const { application, notification } = await syncCustomerApplication(req, request);
  const sentAt = nowIso();
  for (const document of activeDocuments) {
    document.status = "sent_to_customer";
    document.sentAt = sentAt;
  }
  addHistory(
    request,
    req.user,
    "Документы отправлены заказчику",
    application?.number ? `Создан пакет документов ${application.number}` : "Передано заказчику"
  );
  addNotification(
    req.store,
    request,
    "customer.documents.sent",
    "Документы отправлены заказчику",
    request.number,
    ["executor_engineer", "executor_expert"]
  );
  await writeStore(req.store);
  res.json({ request: requestSummary(request), customerApplication: application, customerNotification: notification });
}

app.post("/api/requests/:id/send-documents", requireAuth, asyncRoute(sendDocumentsToCustomerAndCommittee));
app.post("/api/requests/:id/send-to-customer", requireAuth, asyncRoute(sendDocumentsToCustomerAndCommittee));

app.post("/api/requests/:id/prescriptions", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  assertRequired(req.body, ["title", "severity", "description", "deadline"]);
  request.prescriptions ??= [];
  request.prescriptions.push({
    id: newId("presc-executor"),
    number: numberFor("PRESC-EXEC", request.prescriptions.length),
    objectId: request.objectId,
    title: req.body.title.trim(),
    type: req.body.type || "equipment_safety",
    severity: req.body.severity,
    description: req.body.description.trim(),
    deadline: req.body.deadline,
    status: req.body.status || "created",
    deadlineStatus: req.body.deadlineStatus || "due_soon",
    createdAt: nowIso()
  });
  addHistory(request, req.user, "Создано предписание", req.body.title.trim());
  await writeStore(req.store);
  res.status(201).json(requestSummary(request));
}));

app.post("/api/documents/upload", requireAuth, upload.single("file"), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(422).json({ detail: "Файл обязателен" });
  const allowed = new Set([".pdf", ".docx", ".xml", ".jpg", ".jpeg", ".png"]);
  const fileName = decodeUploadFileName(req.file.originalname);
  const ext = path.extname(fileName).toLowerCase();
  if (!allowed.has(ext)) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(422).json({ detail: "Допустимы PDF, DOCX, XML, JPG, PNG" });
  }
  const request = req.body.requestId ? getRequestOrFail(req.store, req.body.requestId, req.user) : null;
  const documentType = req.body.documentType || "external_pdf";
  const contractNumber = String(req.body.contractNumber || request?.contractNumber || "").trim();
  const document = {
    id: newId("doc"),
    requestId: request?.id || null,
    documentType,
    linkedType: req.body.linkedType || "",
    linkedId: req.body.linkedId || "",
    contractNumber: documentType === "contract" ? contractNumber : "",
    fileName,
    storedName: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype,
    status: "uploaded",
    version: Number(req.body.version || 1),
    uploadedBy: req.user.fullName,
    uploadedAt: nowIso(),
    url: `/uploads/${encodePathSegment(req.file.filename)}/${encodePathSegment(fileName)}`,
    extraction: documentType === "contract"
      ? { status: "pending_schema", fields: {}, updatedAt: nowIso() }
      : null
  };
  req.store.documents.unshift(document);
  if (request) {
    request.documents ??= [];
    request.documents.unshift(document.id);
    if (document.documentType === "photo") {
      request.workCard.photos ??= [];
      request.workCard.photos.unshift(document.id);
    }
    if (document.documentType === "contract") {
      request.contractDocumentId = document.id;
      if (contractNumber) request.contractNumber = contractNumber;
    }
    addHistory(request, req.user, "Загружен документ", document.fileName);
  }
  await writeStore(req.store);
  res.status(201).json(document);
}));

app.delete("/api/documents/:id", requireAuth, asyncRoute(async (req, res) => {
  const documentIndex = req.store.documents.findIndex((item) => item.id === req.params.id);
  if (documentIndex === -1) return res.status(404).json({ detail: "Документ не найден" });
  const document = req.store.documents[documentIndex];
  const request = document.requestId ? getRequestOrFail(req.store, document.requestId, req.user) : null;
  if (request && documentWasSent(request, document)) {
    return res.status(409).json({ detail: "Отправленный документ нельзя удалить. Его можно отозвать." });
  }

  req.store.documents.splice(documentIndex, 1);
  if (request) {
    request.documents = (request.documents || []).filter((id) => id !== document.id);
    if (request.contractDocumentId === document.id) request.contractDocumentId = "";
    addHistory(request, req.user, "Удален документ", document.fileName);
    updateTimestamps(request);
  }
  if (document.storedName) {
    const target = path.resolve(uploadDir, path.basename(document.storedName));
    if (target.startsWith(`${uploadDir}${path.sep}`)) {
      await fs.promises.unlink(target).catch(() => {});
    }
  }
  await writeStore(req.store);
  res.json({ ok: true, request: request ? requestSummary(request) : null });
}));

app.post("/api/documents/:id/revoke", requireAuth, asyncRoute(async (req, res) => {
  const document = req.store.documents.find((item) => item.id === req.params.id);
  if (!document) return res.status(404).json({ detail: "Документ не найден" });
  const request = document.requestId ? getRequestOrFail(req.store, document.requestId, req.user) : null;
  if (!request) return res.status(422).json({ detail: "Документ не связан с работой" });
  if (!documentWasSent(request, document)) {
    return res.status(409).json({ detail: "Неотправленный документ можно удалить без отзыва" });
  }
  if (document.status !== "revoked_by_executor") {
    document.status = "revoked_by_executor";
    document.revokedAt = nowIso();
    document.revokedBy = req.user.fullName;
    addHistory(request, req.user, "Документ отозван", document.fileName);
  }
  const { application, notification } = await syncCustomerApplication(req, request);
  addNotification(
    req.store,
    request,
    "customer.document.revoked",
    "Документ отозван",
    document.fileName,
    ["executor_engineer", "executor_expert"]
  );
  await writeStore(req.store);
  res.json({ ok: true, request: requestSummary(request), customerApplication: application, customerNotification: notification });
}));

app.get("/api/documents", requireAuth, asyncRoute(async (req, res) => {
  const allowedRequestIds = new Set(visibleRequests(req.store, req.user).map((item) => item.id));
  const documents = req.store.documents.filter((item) => !item.requestId || allowedRequestIds.has(item.requestId));
  res.json({ items: documents, total: documents.length });
}));

app.get("/api/notifications", requireAuth, asyncRoute(async (req, res) => {
  const items = req.store.notifications.filter(
    (item) => !item.targetRoles?.length || item.targetRoles.includes(req.user.role)
  );
  res.json({ items, total: items.length });
}));

app.post("/api/notifications/:id/read", requireAuth, asyncRoute(async (req, res) => {
  const item = req.store.notifications.find((notification) => notification.id === req.params.id);
  if (!item) return res.status(404).json({ detail: "Уведомление не найдено" });
  item.readBy ??= [];
  if (!item.readBy.includes(req.user.id)) item.readBy.push(req.user.id);
  await writeStore(req.store);
  res.json(item);
}));

app.post("/api/notifications/read-all", requireAuth, asyncRoute(async (req, res) => {
  for (const item of req.store.notifications) {
    if (!item.targetRoles?.length || item.targetRoles.includes(req.user.role)) {
      item.readBy ??= [];
      if (!item.readBy.includes(req.user.id)) item.readBy.push(req.user.id);
    }
  }
  await writeStore(req.store);
  res.json({ ok: true });
}));

app.get("/api/users", requireAuth, asyncRoute(async (req, res) => {
  const users = req.store.users.filter((item) => item.organizationId === req.user.organizationId).map(publicUser);
  res.json({ items: users, roles });
}));

app.post("/api/users", requireAuth, asyncRoute(async (req, res) => {
  requireExpert(req.user);
  assertRequired(req.body, ["fullName", "email", "password", "role"]);
  if (!roles[req.body.role]) return res.status(422).json({ detail: "Неизвестная роль" });
  const email = normalizeEmail(req.body.email);
  if (req.store.users.some((item) => item.email === email)) {
    return res.status(409).json({ detail: "Пользователь с таким email уже существует" });
  }
  const user = {
    id: newId("usr"),
    email,
    passwordHash: hashPassword(req.body.password),
    fullName: req.body.fullName.trim(),
    role: req.body.role,
    organizationId: req.user.organizationId,
    organizationName: req.user.organizationName,
    active: true,
    createdAt: nowIso()
  };
  req.store.users.push(user);
  req.store.audit.unshift({ id: newId("aud"), action: "Создан пользователь", authorName: req.user.fullName, target: user.email, createdAt: nowIso() });
  await writeStore(req.store);
  res.status(201).json(publicUser(user));
}));

app.get("/api/integration/health", requireAuth, asyncRoute(async (_req, res) => {
  const response = await fetch(`${epbBackendUrl}/health`);
  const data = await response.json().catch(() => ({}));
  res.status(response.ok ? 200 : response.status).json({
    backendUrl: epbBackendUrl,
    ok: response.ok,
    data
  });
}));

app.post("/api/integration/requests/:id/submit", requireAuth, asyncRoute(async (req, res) => {
  const request = getRequestOrFail(req.store, req.params.id, req.user);
  const scope = req.body.scope === "object" ? "object" : "full";
  const errors = validateObjectPayload(request, scope === "full");
  if (errors.length) return res.status(422).json({ detail: errors });

  const steps = [];
  const startedAt = nowIso();

  const runStep = async (name, pathname, payload) => {
    try {
      const response = await callEpb(pathname, payload);
      steps.push({ name, pathname, ok: true, response });
      return response;
    } catch (error) {
      steps.push({ name, pathname, ok: false, detail: error.message, status: error.status || 500, payload: error.payload });
      throw error;
    }
  };

  try {
    await runStep("object", "/api/v1/integrations/objects/import", buildObjectPayload(request));
    if (scope === "full") {
      for (const item of request.equipment || []) {
        await runStep("equipment", "/api/v1/integrations/equipment/import", {
          id: item.id,
          objectId: request.objectId,
          name: item.name,
          type: item.type,
          criticality: item.criticality,
          riskIndex: item.riskIndex,
          technicalState: item.technicalState
        });
      }
      await runStep("inspection", "/api/v1/integrations/inspections/import", buildInspectionPayload(request));
      await runStep("declaration", "/api/v1/integrations/declarations/import", buildDeclarationPayload(request));
      for (const prescription of request.prescriptions || []) {
        await runStep("prescription", "/api/v1/integrations/prescriptions/import", prescription);
      }
    }
    const submission = {
      id: newId("sub"),
      requestId: request.id,
      scope,
      status: "success",
      startedAt,
      finishedAt: nowIso(),
      steps
    };
    request.submissions.unshift(submission);
    req.store.submissions.unshift(submission);
    addHistory(
      request,
      req.user,
      scope === "object" ? "Объект отправлен в общий backend" : "Пакет отправлен в общий backend",
      `${steps.length} шаг(ов)`
    );
    await writeStore(req.store);
    res.json({ ok: true, submission, request: requestSummary(request) });
  } catch {
    const submission = {
      id: newId("sub"),
      requestId: request.id,
      scope,
      status: "failed",
      startedAt,
      finishedAt: nowIso(),
      steps
    };
    request.submissions.unshift(submission);
    req.store.submissions.unshift(submission);
    addHistory(request, req.user, "Ошибка отправки в общий backend", steps.at(-1)?.detail || "Ошибка API");
    await writeStore(req.store);
    res.status(502).json({ ok: false, detail: steps.at(-1)?.detail || "Ошибка EPB backend", submission });
  }
}));

app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  res.status(status).json({ detail: error.message || "Внутренняя ошибка платформы исполнителя" });
});

ensureFiles().then(() => {
  app.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Executor platform API: http://127.0.0.1:${port}\n`);
    process.stdout.write(`EPB backend target: ${epbBackendUrl}\n`);
  });
});
