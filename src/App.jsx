import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Gauge,
  History,
  Inbox,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Signature,
  RotateCcw,
  Trash2,
  Upload,
  UserPlus,
  Users
} from "lucide-react";
import { api, getToken, jsonBody, setToken } from "./api";

const navItems = [
  { id: "dashboard", label: "Главная", icon: Gauge },
  { id: "requests", label: "Работы", icon: Inbox },
  { id: "workcards", label: "Рабочие карты", icon: ClipboardCheck },
  { id: "protocols", label: "Проверка", icon: FileText },
  { id: "conclusions", label: "Заключения", icon: FileCheck2 },
  { id: "documents", label: "Документы", icon: Upload },
  { id: "notifications", label: "Уведомления", icon: Bell },
  { id: "profile", label: "Профиль", icon: Settings }
];

const requestStatusLabels = {
  draft: "Черновик",
  in_progress: "В работе",
  data_collected: "Данные собраны",
  protocol_review: "Протокол на проверке",
  protocol_returned: "Протокол возвращен",
  protocol_signed: "Протокол подписан",
  conclusion_draft: "Заключение формируется",
  conclusion_signed: "Заключение подписано",
  sent_to_customer: "Документы отправлены",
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

const protocolStatusLabels = {
  draft: "Черновик",
  review: "На проверке",
  returned: "Возвращен",
  approved: "Утвержден",
  signed: "Подписан"
};

const conclusionStatusLabels = {
  draft: "Черновик",
  editing: "На редактировании",
  signed: "Подписано",
  sent_to_customer: "Отправлено Заказчику",
  returned_by_customer: "Возвращено Заказчиком",
  accepted_by_customer: "Принято Заказчиком"
};

const documentTypeLabels = {
  contract: "Договор",
  work_card: "Рабочая карта",
  protocol: "Протокол",
  expert_conclusion: "Заключение",
  photo: "Фото",
  attachment: "Приложение",
  external_pdf: "Документ",
  customer_response: "Документ заказчика"
};

const emptyWorkCard = {
  conditions: "",
  instrument: "",
  instrumentNumber: "",
  calibrationDate: "",
  controlPoints: "",
  measurements: [],
  defects: [],
  comments: "",
  preliminaryConclusion: ""
};

const emptyConclusion = {
  issuedAt: "",
  validUntil: "",
  result: "attention_required",
  riskIndex: 0,
  summary: "",
  usedDocuments: "",
  surveyResults: "",
  defectsSummary: "",
  finalConclusion: "",
  recommendations: "",
  nextInspectionDate: ""
};

function statusClass(status) {
  if (["completed", "accepted_by_customer", "signed", "approved", "acknowledged", "closed"].includes(status)) return "good";
  if (["protocol_returned", "returned_by_customer", "returned", "needs_revision", "overdue"].includes(status)) return "bad";
  if (["protocol_review", "sent_to_customer", "editing", "review", "read", "in_progress", "waiting_documents", "waiting_response", "sent_to_committee"].includes(status)) return "warn";
  return "neutral";
}

function customerResponseLabel(request) {
  return executorVisibleText(
    customerNotificationStatusLabels[request.customerResponseStatus]
    || request.customerResponseStatusLabel
    || request.customerResponseStatus
    || ""
  );
}

const hiddenParallelRecipient = "\u041a\u043e\u043c\u0438\u0442\u0435\u0442";
const hiddenParallelRecipientDative = "\u041a\u043e\u043c\u0438\u0442\u0435\u0442\u0443";

function executorVisibleText(value) {
  if (!value) return "";
  return String(value)
    .replace(new RegExp(`\\s+и в ${hiddenParallelRecipient}`, "gi"), "")
    .replace(new RegExp(`\\s+и ${hiddenParallelRecipientDative}`, "gi"), "")
    .replace(new RegExp(`Передано заказчику и ${hiddenParallelRecipientDative}`, "gi"), "Передано заказчику")
    .replace(new RegExp(`Отправлено в ${hiddenParallelRecipient}`, "gi"), "Передано")
    .replace(new RegExp(`${hiddenParallelRecipient} запросил доработку`, "gi"), "Запрошена доработка")
    .replace(new RegExp(`в кабинете ${hiddenParallelRecipient}а через общий backend`, "gi"), "у заказчика через общий backend");
}

function riskClass(riskLevel) {
  return riskLevel === "red" ? "bad" : riskLevel === "yellow" ? "warn" : "good";
}

function prettyDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function formatAddress(value) {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value !== "object") return "";
  const keys = ["country", "region", "district", "city", "settlement", "street", "building", "office", "postalCode"];
  const parts = keys.map((key) => value[key]).filter(Boolean);
  if (parts.length) return parts.join(", ");
  return Object.values(value).filter((item) => typeof item === "string" && item.trim()).join(", ");
}

function applyCustomerToForm(form, customer) {
  return {
    ...form,
    customerBin: customer?.bin || form.customerBin,
    customerId: customer?.id || "",
    customerName: customer?.name || "",
    objectAddress: form.objectAddress || formatAddress(customer?.actualAddress) || formatAddress(customer?.legalAddress)
  };
}

function applyCustomerObjectToForm(form, object, customer) {
  if (!object) return form;
  return {
    ...form,
    objectId: object.id || form.objectId,
    objectName: object.name || form.objectName,
    objectType: object.type || form.objectType,
    objectAddress: formatAddress(object.address) || form.objectAddress || formatAddress(customer?.actualAddress) || formatAddress(customer?.legalAddress),
    regionId: object.regionId ?? form.regionId,
    regionName: object.regionName || form.regionName,
    latitude: object.geo?.latitude ?? form.latitude,
    longitude: object.geo?.longitude ?? form.longitude,
    riskIndex: object.riskIndex ?? form.riskIndex,
    productionSiteName: object.productionSite || form.productionSiteName,
    workshopName: object.workshop || form.workshopName
  };
}

function messageFrom(error) {
  return error?.message || "Произошла ошибка";
}

function IconButton({ icon: Icon, children, variant = "secondary", ...props }) {
  return (
    <button className={`btn ${variant}`} {...props}>
      {Icon ? <Icon size={18} /> : null}
      <span>{children}</span>
    </button>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function TextInput(props) {
  return <input className="input" {...props} />;
}

function SelectInput(props) {
  return <select className="input" {...props} />;
}

function TextArea(props) {
  return <textarea className="input textarea" {...props} />;
}

function EmptyState({ title, text, action }) {
  return (
    <div className="empty-state">
      <Inbox size={34} />
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}

function AuthCard({ children, title, subtitle }) {
  return (
    <main className="auth-page">
      <div className="industrial-overlay" />
      <section className="auth-card">
        <h1>ЭПБ AI</h1>
        <p className="auth-subtitle">{subtitle || "Платформа промышленной безопасности"}</p>
        <h2>{title}</h2>
        {children}
      </section>
    </main>
  );
}

function RegisterScreen({ onDone, onSwitchLogin }) {
  const [form, setForm] = useState({
    organizationName: "",
    fullName: "",
    email: "",
    password: "",
    role: "executor_engineer"
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api("/api/auth/register", { method: "POST", body: jsonBody(form) });
      setToken(data.token);
      onDone(data);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Регистрация исполнителя" subtitle="Создание учетной записи в платформе исполнителя">
      <form className="auth-form" onSubmit={submit}>
        <Field label="Исполнительная организация">
          <TextInput value={form.organizationName} onChange={(e) => setForm({ ...form, organizationName: e.target.value })} required />
        </Field>
        <Field label="ФИО пользователя">
          <TextInput value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
        </Field>
        <Field label="Email / Логин">
          <TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label="Пароль">
          <TextInput type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </Field>
        <Field label="Роль">
          <SelectInput value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="executor_expert">Эксперт / Начальник лаборатории</option>
            <option value="executor_engineer">Исполнитель / Полевой специалист</option>
          </SelectInput>
        </Field>
        {error ? <div className="form-error">{error}</div> : null}
        <IconButton icon={UserPlus} variant="primary" disabled={busy}>
          Зарегистрироваться
        </IconButton>
        <button className="auth-switch" type="button" onClick={onSwitchLogin}>
          Уже есть аккаунт? Войти
        </button>
      </form>
    </AuthCard>
  );
}

function LoginScreen({ onLogin, defaultMode = "login" }) {
  const [mode, setMode] = useState(defaultMode);
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  if (mode === "register") {
    return <RegisterScreen onDone={onLogin} onSwitchLogin={() => setMode("login")} />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api("/api/auth/login", { method: "POST", body: jsonBody(form) });
      setToken(data.token);
      onLogin(data);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Вход исполнителя">
      <form className="auth-form" onSubmit={submit}>
        <Field label="Email / Логин">
          <TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label="Пароль">
          <TextInput type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </Field>
        {error ? <div className="form-error">{error}</div> : null}
        <IconButton icon={LogIn} variant="primary" disabled={busy}>
          Войти
        </IconButton>
        <button className="auth-switch" type="button" onClick={() => setMode("register")}>
          Нет аккаунта? Зарегистрироваться
        </button>
      </form>
    </AuthCard>
  );
}

function Shell({ user, organization, page, setPage, children, onLogout, notifications }) {
  const unread = notifications.filter((item) => !item.readBy?.includes(user.id)).length;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div>
            <strong>ЭПБ AI</strong>
            <span>Кабинет исполнителя</span>
          </div>
        </div>
        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={page === item.id ? "active" : ""} onClick={() => setPage(item.id)}>
                <Icon size={20} />
                <span>{item.label}</span>
                {item.id === "notifications" && unread ? <b>{unread}</b> : null}
              </button>
            );
          })}
        </nav>
        <button className="logout" onClick={onLogout}>
          <LogOut size={18} />
          <span>Выйти</span>
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <strong>{organization?.name || "Организация"}</strong>
            <span>{user.roleLabel}</span>
          </div>
          <div className="topbar-user">
            <div>
              <strong>{user.fullName}</strong>
              <span>{user.email}</span>
            </div>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function Dashboard({ dashboard, user, onCreate, openRequest }) {
  const stats = dashboard?.stats || {};
  const expert = user.role === "executor_expert";
  const cards = expert
    ? [
        ["На проверке", stats.protocolsOnReview || 0, ClipboardCheck, "warn"],
        ["Заключения в работе", stats.conclusionsInWork || 0, FileCheck2, "neutral"],
        ["Документы на подпись", stats.documentsToSign || 0, Signature, "good"],
        ["Возвращено Заказчиком", stats.returnedByCustomer || 0, AlertTriangle, "bad"]
      ]
    : [
        ["Мои работы", stats.total || 0, Inbox, "neutral"],
        ["Работы в процессе", stats.inProgress || 0, Edit3, "warn"],
        ["Черновики рабочих карт", stats.workCardDrafts || 0, ClipboardCheck, "neutral"],
        ["Возвращены на доработку", stats.protocolReturned || 0, AlertTriangle, "bad"]
      ];

  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Главная</h2>
          <p>{expert ? "Рабочая очередь эксперта" : "Рабочая очередь полевого специалиста"}</p>
        </div>
        <IconButton icon={Plus} variant="primary" onClick={onCreate}>
          Начать работу
        </IconButton>
      </div>
      <div className="stats-grid">
        {cards.map(([label, value, Icon, tone]) => (
          <div className={`stat-card ${tone}`} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <Icon />
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-title">
          <h3>Последние работы</h3>
        </div>
        {dashboard?.recentRequests?.length ? (
          <RequestTable requests={dashboard.recentRequests} onOpen={openRequest} />
        ) : (
          <EmptyState title="Работ пока нет" action={<IconButton icon={Plus} variant="primary" onClick={onCreate}>Начать работу</IconButton>} />
        )}
      </section>
    </section>
  );
}

function RequestTable({ requests, onOpen }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>№ работы</th>
            <th>Заказчик</th>
            <th>Объект</th>
            <th>Метод</th>
            <th>Статус</th>
            <th>Ответ заказчика</th>
            <th>Дата обследования</th>
            <th>Ответственный</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => (
            <tr key={request.id}>
              <td><strong>{request.number}</strong></td>
              <td>{request.customerName}</td>
              <td>{request.objectName}</td>
              <td>{request.controlMethod}</td>
              <td><span className={`chip ${statusClass(request.status)}`}>{requestStatusLabels[request.status] || request.status}</span></td>
              <td>
                {request.customerResponseStatus ? (
                  <span className={`chip ${statusClass(request.customerResponseStatus)}`}>{customerResponseLabel(request)}</span>
                ) : (
                  <span className="muted">Нет ответа</span>
                )}
              </td>
              <td>{request.inspectionDate}</td>
              <td>{request.responsibleName}</td>
              <td className="right">
                <button className="icon-only" onClick={() => onOpen(request.id)} title="Открыть">
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RequestsView({ requests, onCreate, openRequest, filters, setFilters }) {
  const visible = requests.filter((request) => {
    const query = filters.query.trim().toLowerCase();
    const byQuery = !query || [request.number, request.customerName, request.objectName, request.controlMethod]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
    const byStatus = !filters.status || request.status === filters.status;
    return byQuery && byStatus;
  });

  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Работы</h2>
          <p>Реальный список работ вашей организации</p>
        </div>
        <IconButton icon={Plus} variant="primary" onClick={onCreate}>Начать работу</IconButton>
      </div>
      <div className="toolbar">
        <div className="searchbox">
          <Search size={18} />
          <input value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} placeholder="Поиск" />
        </div>
        <SelectInput value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">Все статусы</option>
          {Object.entries(requestStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectInput>
      </div>
      <section className="panel">
        {visible.length ? (
          <RequestTable requests={visible} onOpen={openRequest} />
        ) : (
          <EmptyState title="Нет работ" action={<IconButton icon={Plus} variant="primary" onClick={onCreate}>Начать работу</IconButton>} />
        )}
      </section>
    </section>
  );
}

function CreateRequestModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    customerBin: "",
    customerId: "",
    customerName: "",
    contractNumber: "",
    objectId: "",
    objectName: "",
    objectType: "mining_geological",
    objectAddress: "",
    regionId: "",
    regionName: "",
    latitude: "",
    longitude: "",
    controlMethod: "",
    inspectionBasis: "",
    inspectionDate: "",
    comment: "",
    riskIndex: 0
  });
  const [customerResults, setCustomerResults] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedObjectId, setSelectedObjectId] = useState("");
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const selectObject = (object, customer = selectedCustomer) => {
    setSelectedObjectId(object?.id || "");
    setForm((current) => applyCustomerObjectToForm(current, object, customer));
  };

  const applySelectedCustomer = (customer) => {
    const objects = customer?.objects || [];
    const firstObject = objects[0] || null;
    setSelectedCustomer(customer);
    setSelectedObjectId(firstObject?.id || "");
    setCustomerResults([]);
    setCustomerError("");
    setForm((current) => {
      const withCustomer = applyCustomerToForm(current, customer);
      return firstObject ? applyCustomerObjectToForm(withCustomer, firstObject, customer) : withCustomer;
    });
  };

  const changeCustomerBin = (event) => {
    const customerBin = digitsOnly(event.target.value).slice(0, 12);
    setSelectedCustomer(null);
    setSelectedObjectId("");
    setCustomerResults([]);
    setCustomerError("");
    setForm((current) => ({
      ...current,
      customerBin,
      customerId: "",
      customerName: "",
      objectId: "",
      objectName: "",
      objectAddress: "",
      regionId: "",
      regionName: "",
      latitude: "",
      longitude: ""
    }));
  };

  const loadCustomerByBin = async (bin) => {
    setCustomerLoading(true);
    setCustomerError("");
    try {
      const customer = await api(`/api/customer-organizations/by-bin/${digitsOnly(bin)}`);
      applySelectedCustomer(customer);
    } catch (err) {
      setSelectedCustomer(null);
      setCustomerResults([]);
      setCustomerError(messageFrom(err));
    } finally {
      setCustomerLoading(false);
    }
  };

  useEffect(() => {
    const query = form.customerBin;
    if (selectedCustomer?.bin === query) return undefined;
    if (query.length < 3) {
      setCustomerResults([]);
      setCustomerError("");
      setCustomerLoading(false);
      return undefined;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setCustomerLoading(true);
      setCustomerError("");
      try {
        if (query.length === 12) {
          const customer = await api(`/api/customer-organizations/by-bin/${query}`);
          if (active) applySelectedCustomer(customer);
        } else {
          const data = await api(`/api/customer-organizations/search?query=${encodeURIComponent(query)}`);
          if (active) setCustomerResults(data.items || []);
        }
      } catch (err) {
        if (active) {
          setSelectedCustomer(null);
          setCustomerResults([]);
          setCustomerError(query.length === 12 ? messageFrom(err) : "");
        }
      } finally {
        if (active) setCustomerLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [form.customerBin, selectedCustomer?.bin]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.customerBin || !form.customerId || !form.customerName) {
      setError("Выберите заказчика из базы по БИН");
      return;
    }
    setBusy(true);
    try {
      const request = await api("/api/requests", { method: "POST", body: jsonBody(form) });
      onCreated(request);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <h3>Начало работы</h3>
          <button type="button" className="icon-only" onClick={onClose}>×</button>
        </div>
        <div className="form-grid two">
          <div className="field customer-lookup full">
            <span>Укажите БИН заказчика</span>
            <TextInput
              inputMode="numeric"
              maxLength="12"
              placeholder="12 цифр БИН"
              value={form.customerBin}
              onChange={changeCustomerBin}
              required
            />
            {customerLoading ? <small className="lookup-status">Поиск компании</small> : null}
            {customerError ? <small className="lookup-status error">{customerError}</small> : null}
            {customerResults.length && !selectedCustomer ? (
              <div className="lookup-results">
                {customerResults.map((customer) => (
                  <button type="button" key={customer.id} onClick={() => loadCustomerByBin(customer.bin)}>
                    <strong>{customer.name}</strong>
                    <span>БИН {customer.bin}{customer.objectCount !== undefined ? ` · объектов: ${customer.objectCount}` : ""}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {selectedCustomer ? (
              <div className="lookup-selected">
                <strong>{selectedCustomer.name}</strong>
                <span>БИН {selectedCustomer.bin}</span>
                {formatAddress(selectedCustomer.actualAddress) || formatAddress(selectedCustomer.legalAddress) ? (
                  <span>{formatAddress(selectedCustomer.actualAddress) || formatAddress(selectedCustomer.legalAddress)}</span>
                ) : null}
              </div>
            ) : null}
          </div>
          <Field label="Номер договора">
            <TextInput
              placeholder="Можно заполнить позже"
              value={form.contractNumber}
              onChange={(e) => setForm({ ...form, contractNumber: e.target.value })}
            />
          </Field>
          {selectedCustomer?.objects?.length ? (
            <Field label="Объект заказчика">
              <SelectInput
                value={selectedObjectId}
                onChange={(event) => {
                  const object = selectedCustomer.objects.find((item) => item.id === event.target.value);
                  selectObject(object);
                }}
              >
                {selectedCustomer.objects.map((object) => (
                  <option key={object.id} value={object.id}>{object.name}</option>
                ))}
              </SelectInput>
            </Field>
          ) : null}
          <Field label="Объект"><TextInput value={form.objectName} onChange={(e) => setForm({ ...form, objectName: e.target.value })} required /></Field>
          <Field label="Отрасль опасных производственных объектов">
            <SelectInput value={form.objectType} onChange={(e) => setForm({ ...form, objectType: e.target.value })}>
              <option value="mining_geological">Горная и геологоразведочная работа</option>
              <option value="oil_gas">Нефтяная и газовая отрасль</option>
              <option value="chemical">Химическая отрасль</option>
              <option value="metallurgy">Металлургическая отрасль</option>
              <option value="blasting_other_hazardous">Взрывные работы и другие опасные производственные процессы.</option>
            </SelectInput>
          </Field>
          <Field label="Адрес объекта"><TextInput value={form.objectAddress} onChange={(e) => setForm({ ...form, objectAddress: e.target.value })} required /></Field>
          <Field label="Дата обследования"><TextInput type="date" value={form.inspectionDate} onChange={(e) => setForm({ ...form, inspectionDate: e.target.value })} required /></Field>
        </div>
        {error ? <div className="form-error">{error}</div> : null}
        <div className="modal-actions">
          <IconButton icon={Save} variant="primary" disabled={busy}>Сохранить</IconButton>
          <button className="btn secondary" type="button" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </div>
  );
}

function DetailPage({ request, user, documents, refreshRequest, setPage }) {
  const [activeTab, setActiveTab] = useState("approval");
  const [previewDocumentId, setPreviewDocumentId] = useState("");
  const linkedDocuments = useMemo(
    () => request ? documents.filter((item) => item.requestId === request.id) : [],
    [documents, request?.id]
  );
  useEffect(() => {
    setActiveTab("approval");
    setPreviewDocumentId("");
  }, [request?.id]);
  if (!request) return null;
  const previewDocument = linkedDocuments.find((item) => item.id === previewDocumentId) || linkedDocuments[0] || null;
  const sent = request.status === "sent_to_customer" || Boolean(request.customerApplicationId);
  const customerLabel = customerResponseLabel(request);
  const processDone = ["accepted_by_customer", "completed"].includes(request.status) || ["completed", "acknowledged", "closed"].includes(request.customerResponseStatus);
  const processRevision = ["returned_by_customer", "needs_revision"].includes(request.status) || request.customerResponseStatus === "needs_revision";
  const processTitle = processDone ? "Процесс завершен" : processRevision ? "Требует доработки" : sent ? "На согласовании" : "Работа готовится";
  const processStatus = customerLabel || (sent ? "Ожидает ответа заказчика" : "Документы не отправлены");
  const tabs = [
    ["approval", "Согласование"],
    ["preview", "Предпросмотр"],
    ["task", "О задаче"],
    ["history", "История"],
    ["document", "Документ", linkedDocuments.length]
  ];

  const openPreview = (document) => {
    setPreviewDocumentId(document.id);
    setActiveTab("preview");
  };

  return (
    <section className="page-stack process-page">
      <div className="page-heading process-heading">
        <div>
          <h2>Согласование {request.customerApplicationNumber || request.number}</h2>
          <p>Пакет результатов и документов от исполнителя · {request.objectName}</p>
        </div>
        <div className="actions-row">
          <button className="btn secondary" type="button" onClick={() => setPage("requests")}>Перейти к списку работ</button>
          <button className="btn primary" type="button" onClick={() => setPage("dashboard")}>На главную</button>
        </div>
      </div>

      <div className={`process-banner ${processDone ? "good" : processRevision ? "bad" : "warn"}`}>
        <Check size={20} />
        <strong>{processTitle}</strong>
        <span className={`chip ${statusClass(request.customerResponseStatus || request.status)}`}>{processStatus}</span>
      </div>

      <div className="process-info-bar">
        <strong>Информация о процессе</strong>
        <span>Дата обследования: {request.inspectionDate || "Не указана"}</span>
      </div>

      <div className="process-tabs">
        {tabs.map(([id, label, count]) => (
          <button className={activeTab === id ? "active" : ""} type="button" key={id} onClick={() => setActiveTab(id)}>
            {label}
            {count ? <b>{count}</b> : null}
          </button>
        ))}
      </div>

      {activeTab === "approval" ? (
        <ApprovalPanel request={request} documents={linkedDocuments} refreshRequest={refreshRequest} onPreview={openPreview} />
      ) : null}
      {activeTab === "preview" ? <PreviewPanel document={previewDocument} /> : null}
      {activeTab === "task" ? <OverviewPanel request={request} refreshRequest={refreshRequest} /> : null}
      {activeTab === "history" ? <HistoryPanel request={request} /> : null}
      {activeTab === "document" ? <DocumentsPanel request={request} documents={documents} refreshRequest={refreshRequest} /> : null}
    </section>
  );
}

function documentWorkflowStatus(request, document = null) {
  if (document?.status === "revoked_by_executor") return "Отозван";
  if (document) return isDocumentSent(request, document) ? "На согласовании" : "Готов к отправке";
  if (["accepted_by_customer", "completed"].includes(request.status) || ["completed", "acknowledged", "closed"].includes(request.customerResponseStatus)) {
    return "Принято заказчиком";
  }
  if (["returned_by_customer", "needs_revision"].includes(request.status) || request.customerResponseStatus === "needs_revision") {
    return "На доработке";
  }
  if (request.status === "sent_to_customer" || request.customerApplicationId) return "На согласовании";
  return "Черновик";
}

function isDocumentSent(request, document) {
  if (!document || document.status === "revoked_by_executor") return false;
  if (["sent_to_customer", "customer_review", "accepted_by_customer", "accepted_by_committee"].includes(document.status)) return true;
  if (!request?.customerApplicationId || document.status !== "uploaded") return false;
  const sentAt = document.sentAt || request.lastSentToCustomerAt || request.sentToCustomerAt;
  if (!sentAt || !document.uploadedAt) return false;
  return new Date(document.uploadedAt).getTime() <= new Date(sentAt).getTime();
}

function ApprovalPanel({ request, documents, refreshRequest, onPreview }) {
  const pdfInputRef = useRef(null);
  const wordInputRef = useRef(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const uploadDocument = async (file, kind) => {
    if (!file) return;
    const fileName = file.name.toLowerCase();
    const isPdf = kind === "pdf" && fileName.endsWith(".pdf");
    const isWord = kind === "word" && fileName.endsWith(".docx");
    if (!isPdf && !isWord) {
      setError(kind === "pdf" ? "Выберите файл в формате PDF" : "Выберите файл Word в формате DOCX");
      return;
    }
    setBusy(kind);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("requestId", request.id);
      form.set("documentType", "external_pdf");
      const uploaded = await api("/api/documents/upload", { method: "POST", body: form });
      onPreview(uploaded);
      await refreshRequest();
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy("");
    }
  };

  const onFileChange = (event, kind) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    uploadDocument(file, kind);
  };

  const removeDocument = async (document) => {
    const sent = isDocumentSent(request, document);
    const ok = window.confirm(sent ? "Отозвать этот документ у заказчика?" : "Удалить этот загруженный документ?");
    if (!ok) return;
    setBusy(document.id);
    setError("");
    try {
      const data = await api(
        sent ? `/api/documents/${document.id}/revoke` : `/api/documents/${document.id}`,
        { method: sent ? "POST" : "DELETE" }
      );
      await refreshRequest(data.request);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="process-tab-stack">
      <section className="panel process-panel">
        <div className="process-section-head">
          <div>
            <h3>Документы на согласовании</h3>
            <p>Проверьте приложенные файлы и отправьте пакет заказчику. Ответ заказчика появится здесь автоматически.</p>
          </div>
          <div className="table-actions">
            <input
              ref={pdfInputRef}
              className="visually-hidden-file"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => onFileChange(event, "pdf")}
            />
            <input
              ref={wordInputRef}
              className="visually-hidden-file"
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => onFileChange(event, "word")}
            />
            <IconButton icon={Upload} onClick={() => pdfInputRef.current?.click()} disabled={Boolean(busy)}>
              {busy === "pdf" ? "Загрузка PDF" : "Загрузить PDF"}
            </IconButton>
            <IconButton icon={FileText} variant="primary" onClick={() => wordInputRef.current?.click()} disabled={Boolean(busy)}>
              {busy === "word" ? "Загрузка Word" : "Загрузить Word"}
            </IconButton>
          </div>
        </div>
        {error ? <div className="form-error">{error}</div> : null}
        {documents.length ? (
          <div className="document-workflow-list">
            {documents.map((document) => (
              <div className="document-workflow-row" key={document.id}>
                <FileText size={22} />
                <div>
                  <strong>{document.fileName}</strong>
                  <span>
                    {documentTypeLabels[document.documentType] || document.documentType}
                    {document.contractNumber ? ` · № ${document.contractNumber}` : ""}
                    {" · "}{documentWorkflowStatus(request, document)}
                    {document.uploadedAt ? ` · ${prettyDate(document.uploadedAt)}` : ""}
                  </span>
                </div>
                <div className="table-actions">
                  <IconButton icon={Eye} onClick={() => onPreview(document)}>Предпросмотр</IconButton>
                  <a className="btn secondary" href={document.url} target="_blank" rel="noreferrer">
                    <Download size={18} />
                    <span>Скачать</span>
                  </a>
                  {document.status === "revoked_by_executor" ? null : (
                    <IconButton
                      icon={isDocumentSent(request, document) ? RotateCcw : Trash2}
                      variant={isDocumentSent(request, document) ? "secondary" : "danger"}
                      onClick={() => removeDocument(document)}
                      disabled={Boolean(busy)}
                    >
                      {isDocumentSent(request, document) ? "Отозвать" : "Удалить"}
                    </IconButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="Документы пока не приложены" text="Загрузите файлы на вкладке Документ." />
        )}
      </section>
      <CustomerResponsePanel request={request} />
      <CustomerSendPanel request={request} documents={documents} refreshRequest={refreshRequest} />
    </section>
  );
}

function isInlineMediaDocument(document) {
  const name = String(document?.fileName || "").toLowerCase();
  const mime = String(document?.mimeType || "").toLowerCase();
  return mime.startsWith("image/") || mime === "application/pdf" || name.endsWith(".pdf") || name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg");
}

function isDocxDocument(document) {
  const name = String(document?.fileName || "").toLowerCase();
  const mime = String(document?.mimeType || "").toLowerCase();
  return mime.includes("wordprocessingml.document") || name.endsWith(".docx");
}

function DocumentPreviewBody({ document }) {
  const isDocx = isDocxDocument(document);
  const [state, setState] = useState({ status: "idle", html: "", error: "" });

  useEffect(() => {
    if (!document?.url || !isDocx) {
      setState({ status: "idle", html: "", error: "" });
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: "loading", html: "", error: "" });
    fetch(document.url, { signal: controller.signal, credentials: "include" })
      .then((response) => {
        if (!response.ok) throw new Error("Не удалось загрузить DOCX для предпросмотра");
        return response.arrayBuffer();
      })
      .then(async (arrayBuffer) => {
        const module = await import("mammoth/mammoth.browser.js");
        const mammoth = module.default || module;
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (!cancelled) setState({ status: "ready", html: result.value || "", error: "" });
      })
      .catch((error) => {
        if (!cancelled && error?.name !== "AbortError") {
          setState({ status: "error", html: "", error: messageFrom(error) });
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [document?.id, document?.url, isDocx]);

  if (isInlineMediaDocument(document)) {
    return (
      <div className="document-preview-frame">
        {String(document.mimeType || "").startsWith("image/") ? (
          <img src={document.url} alt={document.fileName} />
        ) : (
          <iframe title={document.fileName} src={document.url} />
        )}
      </div>
    );
  }

  if (isDocx) {
    if (state.status === "loading") {
      return (
        <div className="document-preview-empty">
          <RefreshCw className="spin" size={34} />
          <strong>Готовим предпросмотр Word</strong>
          <span>Документ открывается онлайн, скачивать его для проверки не нужно.</span>
        </div>
      );
    }
    if (state.status === "ready") {
      return (
        <div className="document-preview-frame document-preview-docx" data-no-translate>
          {state.html ? <div dangerouslySetInnerHTML={{ __html: state.html }} /> : <p>Документ пустой или не содержит текста для предпросмотра.</p>}
        </div>
      );
    }
    return (
      <div className="document-preview-empty">
        <FileText size={42} />
        <strong>Не удалось открыть Word онлайн</strong>
        <span>{state.error || "Скачайте файл отдельной кнопкой и проверьте его во внешней программе."}</span>
      </div>
    );
  }

  return (
    <div className="document-preview-empty">
      <FileText size={42} />
      <strong>Онлайн-просмотр для этого формата недоступен</strong>
      <span>Скачайте файл отдельной кнопкой или откройте его во внешней программе.</span>
    </div>
  );
}

function PreviewPanel({ document }) {
  if (!document) {
    return <section className="panel process-panel"><EmptyState title="Документ не выбран" text="Загрузите документ или откройте предпросмотр из вкладки Согласование." /></section>;
  }
  return (
    <section className="panel process-panel">
      <div className="panel-title">
        <div>
          <h3>Предпросмотр документа</h3>
          <p className="muted">{document.fileName}</p>
        </div>
        <a className="btn secondary" href={document.url} target="_blank" rel="noreferrer">
          <Download size={18} />
          <span>Скачать</span>
        </a>
      </div>
      <DocumentPreviewBody document={document} />
    </section>
  );
}

function OverviewPanel({ request, refreshRequest }) {
  const [form, setForm] = useState(request);
  const [error, setError] = useState("");
  useEffect(() => setForm(request), [request.id, request.updatedAt]);

  const save = async () => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}`, { method: "PUT", body: jsonBody(form) });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };

  return (
    <section className="panel wide">
      <div className="panel-title">
        <h3>О задаче</h3>
        <IconButton icon={Save} onClick={save}>Сохранить</IconButton>
      </div>
      <div className="form-grid three">
        <Field label="БИН заказчика"><TextInput inputMode="numeric" maxLength="12" value={form.customerBin || ""} onChange={(e) => setForm({ ...form, customerBin: digitsOnly(e.target.value).slice(0, 12) })} /></Field>
        <Field label="Компания"><TextInput value={form.customerName || ""} disabled /></Field>
        <Field label="Номер договора"><TextInput value={form.contractNumber || ""} onChange={(e) => setForm({ ...form, contractNumber: e.target.value })} /></Field>
        <Field label="Объект"><TextInput value={form.objectName || ""} onChange={(e) => setForm({ ...form, objectName: e.target.value })} /></Field>
        <Field label="Отрасль ОПО"><TextInput value={form.objectType || ""} onChange={(e) => setForm({ ...form, objectType: e.target.value })} /></Field>
        <Field label="Адрес"><TextInput value={form.objectAddress || ""} onChange={(e) => setForm({ ...form, objectAddress: e.target.value })} /></Field>
        <Field label="Дата обследования"><TextInput type="date" value={form.inspectionDate || ""} onChange={(e) => setForm({ ...form, inspectionDate: e.target.value })} /></Field>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </section>
  );
}

function EquipmentPanel({ request, refreshRequest }) {
  const [form, setForm] = useState({ name: "", type: "", criticality: "medium", riskIndex: "", technicalState: "" });
  const [error, setError] = useState("");
  const add = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}/equipment`, { method: "POST", body: jsonBody(form) });
      setForm({ name: "", type: "", criticality: "medium", riskIndex: "", technicalState: "" });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  const remove = async (id) => {
    const updated = await api(`/api/requests/${request.id}/equipment/${id}`, { method: "DELETE" });
    refreshRequest(updated);
  };
  return (
    <section className="panel">
      <div className="panel-title"><h3>Оборудование</h3></div>
      {request.equipment?.length ? (
        <div className="mini-list">
          {request.equipment.map((item) => (
            <div className="mini-row" key={item.id}>
              <div><strong>{item.name}</strong><span>{item.type} · {item.criticality}</span></div>
              <button className="link-button danger" onClick={() => remove(item.id)}>Удалить</button>
            </div>
          ))}
        </div>
      ) : <p className="muted">Оборудование не добавлено</p>}
      <form className="compact-form" onSubmit={add}>
        <Field label="Название"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
        <Field label="Тип"><TextInput value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} required /></Field>
        <Field label="Критичность">
          <SelectInput value={form.criticality} onChange={(e) => setForm({ ...form, criticality: e.target.value })}>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
            <option value="critical">critical</option>
          </SelectInput>
        </Field>
        <Field label="RiskIndex"><TextInput type="number" min="0" max="100" value={form.riskIndex} onChange={(e) => setForm({ ...form, riskIndex: e.target.value })} /></Field>
        <Field label="Техническое состояние"><TextArea value={form.technicalState} onChange={(e) => setForm({ ...form, technicalState: e.target.value })} /></Field>
        {error ? <div className="form-error">{error}</div> : null}
        <IconButton icon={Plus}>Добавить</IconButton>
      </form>
    </section>
  );
}

function WorkCardPanel({ request, refreshRequest }) {
  const [card, setCard] = useState({ ...emptyWorkCard, ...(request.workCard || {}) });
  const [measurement, setMeasurement] = useState({ point: "", parameter: "", value: "", unit: "", comment: "" });
  const [defect, setDefect] = useState({ type: "", location: "", size: "", criticality: "medium", description: "" });
  const [error, setError] = useState("");
  useEffect(() => setCard({ ...emptyWorkCard, ...(request.workCard || {}) }), [request.id, request.updatedAt]);

  const save = async () => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}/work-card`, { method: "PUT", body: jsonBody(card) });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  const submit = async () => {
    setError("");
    try {
      await save();
      const updated = await api(`/api/requests/${request.id}/work-card/submit`, { method: "POST" });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  const addMeasurement = () => {
    if (!measurement.point || !measurement.parameter || !measurement.value) return;
    setCard({ ...card, measurements: [...(card.measurements || []), { ...measurement, id: crypto.randomUUID() }] });
    setMeasurement({ point: "", parameter: "", value: "", unit: "", comment: "" });
  };
  const addDefect = () => {
    if (!defect.type || !defect.location) return;
    setCard({ ...card, defects: [...(card.defects || []), { ...defect, id: crypto.randomUUID() }] });
    setDefect({ type: "", location: "", size: "", criticality: "medium", description: "" });
  };

  return (
    <section className="panel wide">
      <div className="panel-title">
        <h3>Рабочая карта</h3>
        <span className={`chip ${card.status === "submitted" ? "good" : "neutral"}`}>{card.status === "submitted" ? "Отправлена" : "Черновик"}</span>
      </div>
      <div className="form-grid three">
        <Field label="ФИО исполнителя"><TextInput value={request.responsibleName || ""} disabled /></Field>
        <Field label="Прибор"><TextInput value={card.instrument || ""} onChange={(e) => setCard({ ...card, instrument: e.target.value })} /></Field>
        <Field label="Номер прибора"><TextInput value={card.instrumentNumber || ""} onChange={(e) => setCard({ ...card, instrumentNumber: e.target.value })} /></Field>
        <Field label="Дата поверки"><TextInput type="date" value={card.calibrationDate || ""} onChange={(e) => setCard({ ...card, calibrationDate: e.target.value })} /></Field>
        <Field label="Точки контроля"><TextInput value={card.controlPoints || ""} onChange={(e) => setCard({ ...card, controlPoints: e.target.value })} /></Field>
      </div>
      <Field label="Условия проведения работ"><TextArea value={card.conditions || ""} onChange={(e) => setCard({ ...card, conditions: e.target.value })} /></Field>
      <div className="subpanel">
        <h4>Замеры</h4>
        <div className="inline-form">
          <TextInput placeholder="Точка" value={measurement.point} onChange={(e) => setMeasurement({ ...measurement, point: e.target.value })} />
          <TextInput placeholder="Параметр" value={measurement.parameter} onChange={(e) => setMeasurement({ ...measurement, parameter: e.target.value })} />
          <TextInput placeholder="Значение" value={measurement.value} onChange={(e) => setMeasurement({ ...measurement, value: e.target.value })} />
          <TextInput placeholder="Ед." value={measurement.unit} onChange={(e) => setMeasurement({ ...measurement, unit: e.target.value })} />
          <button type="button" className="icon-only filled" onClick={addMeasurement} title="Добавить замер"><Plus size={18} /></button>
        </div>
        <TinyTable rows={card.measurements || []} columns={["point", "parameter", "value", "unit", "comment"]} empty="Замеров пока нет" />
      </div>
      <div className="subpanel">
        <h4>Дефекты</h4>
        <div className="inline-form">
          <TextInput placeholder="Тип" value={defect.type} onChange={(e) => setDefect({ ...defect, type: e.target.value })} />
          <TextInput placeholder="Место" value={defect.location} onChange={(e) => setDefect({ ...defect, location: e.target.value })} />
          <TextInput placeholder="Размер" value={defect.size} onChange={(e) => setDefect({ ...defect, size: e.target.value })} />
          <SelectInput value={defect.criticality} onChange={(e) => setDefect({ ...defect, criticality: e.target.value })}>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
            <option value="critical">critical</option>
          </SelectInput>
          <button type="button" className="icon-only filled" onClick={addDefect} title="Добавить дефект"><Plus size={18} /></button>
        </div>
        <TinyTable rows={card.defects || []} columns={["type", "location", "size", "criticality", "description"]} empty="Дефектов пока нет" />
      </div>
      <Field label="Комментарий"><TextArea value={card.comments || ""} onChange={(e) => setCard({ ...card, comments: e.target.value })} /></Field>
      <Field label="Предварительный вывод"><TextArea value={card.preliminaryConclusion || ""} onChange={(e) => setCard({ ...card, preliminaryConclusion: e.target.value })} /></Field>
      {error ? <div className="form-error">{error}</div> : null}
      <div className="actions-row">
        <IconButton icon={Save} onClick={save}>Сохранить черновик</IconButton>
        <IconButton icon={Send} variant="primary" onClick={submit}>Отправить на протокол</IconButton>
      </div>
    </section>
  );
}

function ProtocolPanel({ request, user, refreshRequest }) {
  const protocol = request.protocol;
  const expert = user.role === "executor_expert";
  const [comment, setComment] = useState("");
  const [conclusion, setConclusion] = useState(protocol?.conclusion || "");
  const [error, setError] = useState("");
  useEffect(() => setConclusion(protocol?.conclusion || ""), [protocol?.id, protocol?.updatedAt]);

  const call = async (path, body) => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}${path}`, { method: "POST", body: body ? jsonBody(body) : undefined });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  const save = async () => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}/protocol`, { method: "PUT", body: jsonBody({ conclusion }) });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };

  return (
    <section className="panel">
      <div className="panel-title">
        <h3>Протокол</h3>
        {protocol ? <span className={`chip ${statusClass(protocol.status)}`}>{protocolStatusLabels[protocol.status]}</span> : null}
      </div>
      {!protocol ? (
        <IconButton icon={FileText} onClick={() => call("/protocol/generate")}>Сформировать протокол</IconButton>
      ) : (
        <div className="stack">
          <div className="kv"><span>Номер</span><strong>{protocol.number}</strong></div>
          <div className="kv"><span>Версия</span><strong>{protocol.version}</strong></div>
          {protocol.signedAt ? <div className="kv"><span>Подписан</span><strong>{prettyDate(protocol.signedAt)}</strong></div> : null}
          <Field label="Вывод протокола"><TextArea value={conclusion} disabled={protocol.status === "signed"} onChange={(e) => setConclusion(e.target.value)} /></Field>
          {protocol.reviewerComment ? <div className="note bad">{protocol.reviewerComment}</div> : null}
          {error ? <div className="form-error">{error}</div> : null}
          <div className="actions-row">
            {protocol.status !== "signed" ? <IconButton icon={Save} onClick={save}>Сохранить</IconButton> : null}
            {protocol.status !== "signed" ? <IconButton icon={Send} variant="primary" onClick={() => call("/protocol/submit")}>На проверку</IconButton> : null}
            {expert && protocol.status === "review" ? <IconButton icon={Check} onClick={() => call("/protocol/approve")}>Утвердить</IconButton> : null}
            {expert && protocol.status === "approved" ? <IconButton icon={Signature} variant="primary" onClick={() => call("/protocol/sign")}>Подписать</IconButton> : null}
          </div>
          {expert && protocol.status === "review" ? (
            <div className="reject-box">
              <TextArea placeholder="Комментарий возврата" value={comment} onChange={(e) => setComment(e.target.value)} />
              <IconButton icon={AlertTriangle} variant="danger" onClick={() => call("/protocol/reject", { comment })}>Вернуть</IconButton>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function ConclusionPanel({ request, user, refreshRequest }) {
  const expert = user.role === "executor_expert";
  const conclusion = request.conclusion;
  const [form, setForm] = useState({ ...emptyConclusion, ...(conclusion || {}) });
  const [customerComment, setCustomerComment] = useState("");
  const [error, setError] = useState("");
  useEffect(() => setForm({ ...emptyConclusion, ...(conclusion || {}) }), [conclusion?.id, conclusion?.updatedAt]);

  const call = async (path, body) => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}${path}`, { method: "POST", body: body ? jsonBody(body) : undefined });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  const save = async () => {
    setError("");
    try {
      const updated = await api(`/api/requests/${request.id}/conclusion`, { method: "PUT", body: jsonBody(form) });
      refreshRequest(updated);
    } catch (err) {
      setError(messageFrom(err));
    }
  };

  return (
    <section className="panel wide">
      <div className="panel-title">
        <h3>Заключение ЭПБ</h3>
        {conclusion ? <span className={`chip ${statusClass(conclusion.status)}`}>{conclusionStatusLabels[conclusion.status]}</span> : null}
      </div>
      {!conclusion ? (
        <IconButton icon={FileCheck2} disabled={!expert} onClick={() => call("/conclusion/generate")}>Создать заключение</IconButton>
      ) : (
        <div className="stack">
          <div className="form-grid three">
            <Field label="Номер"><TextInput value={conclusion.number || ""} disabled /></Field>
            <Field label="Дата"><TextInput type="date" value={form.issuedAt || ""} onChange={(e) => setForm({ ...form, issuedAt: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
            <Field label="RiskIndex"><TextInput type="number" min="0" max="100" value={form.riskIndex ?? 0} onChange={(e) => setForm({ ...form, riskIndex: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
            <Field label="Результат">
              <SelectInput value={form.result || "attention_required"} onChange={(e) => setForm({ ...form, result: e.target.value })} disabled={!expert || conclusion.status !== "editing"}>
                <option value="safe">safe</option>
                <option value="attention_required">attention_required</option>
                <option value="danger">danger</option>
              </SelectInput>
            </Field>
            <Field label="Следующее обследование"><TextInput type="date" value={form.nextInspectionDate || ""} onChange={(e) => setForm({ ...form, nextInspectionDate: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
            <Field label="RiskLevel"><TextInput value={form.riskLevel || request.riskLevel} disabled /></Field>
          </div>
          <Field label="Использованные документы"><TextArea value={form.usedDocuments || ""} onChange={(e) => setForm({ ...form, usedDocuments: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          <Field label="Результаты обследования"><TextArea value={form.surveyResults || ""} onChange={(e) => setForm({ ...form, surveyResults: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          <Field label="Выявленные дефекты"><TextArea value={form.defectsSummary || ""} onChange={(e) => setForm({ ...form, defectsSummary: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          <Field label="Вывод о состоянии объекта"><TextArea value={form.finalConclusion || ""} onChange={(e) => setForm({ ...form, finalConclusion: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          <Field label="Рекомендации"><TextArea value={form.recommendations || ""} onChange={(e) => setForm({ ...form, recommendations: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          <Field label="Резюме"><TextArea value={form.summary || ""} onChange={(e) => setForm({ ...form, summary: e.target.value })} disabled={!expert || conclusion.status !== "editing"} /></Field>
          {conclusion.signedAt ? <div className="note good">Подписант: {conclusion.signedBy}, {prettyDate(conclusion.signedAt)}</div> : null}
          {error ? <div className="form-error">{error}</div> : null}
          <div className="actions-row">
            {expert && conclusion.status === "editing" ? <IconButton icon={Save} onClick={save}>Сохранить</IconButton> : null}
            {expert && conclusion.status === "editing" ? <IconButton icon={Signature} variant="primary" onClick={() => call("/conclusion/sign")}>Подписать</IconButton> : null}
            {expert && conclusion.status === "signed" ? <IconButton icon={Send} variant="primary" onClick={() => call("/conclusion/send-to-customer")}>Отправить документы</IconButton> : null}
            {expert && conclusion.status === "sent_to_customer" ? <IconButton icon={Check} onClick={() => call("/conclusion/customer-status", { status: "accepted" })}>Принято</IconButton> : null}
          </div>
          {expert && conclusion.status === "sent_to_customer" ? (
            <div className="reject-box">
              <TextArea placeholder="Замечание Заказчика" value={customerComment} onChange={(e) => setCustomerComment(e.target.value)} />
              <IconButton icon={AlertTriangle} variant="danger" onClick={() => call("/conclusion/customer-status", { status: "returned", comment: customerComment })}>Возвращено</IconButton>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function DocumentsPanel({ request, documents, refreshRequest }) {
  const linked = documents.filter((item) => item.requestId === request.id);
  const [file, setFile] = useState(null);
  const [documentType, setDocumentType] = useState("contract");
  const [contractNumber, setContractNumber] = useState(request.contractNumber || "");
  const [error, setError] = useState("");
  useEffect(() => setContractNumber(request.contractNumber || ""), [request.id, request.contractNumber]);
  const upload = async (event) => {
    event.preventDefault();
    if (!file) return;
    setError("");
    const form = new FormData();
    form.set("file", file);
    form.set("requestId", request.id);
    form.set("documentType", documentType);
    if (documentType === "contract") form.set("contractNumber", contractNumber);
    try {
      await api("/api/documents/upload", { method: "POST", body: form });
      setFile(null);
      refreshRequest();
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  return (
    <section className="panel">
      <div className="panel-title"><h3>Документы</h3></div>
      {linked.length ? (
        <div className="mini-list">
          {linked.map((doc) => (
            <a className="mini-row document-link" href={doc.url} target="_blank" rel="noreferrer" key={doc.id}>
              <div>
                <strong>{doc.fileName}</strong>
                <span>
                  {documentTypeLabels[doc.documentType] || doc.documentType} · v{doc.version}
                  {doc.contractNumber ? ` · № ${doc.contractNumber}` : ""}
                </span>
              </div>
              <Download size={18} />
            </a>
          ))}
        </div>
      ) : <p className="muted">Файлы не загружены</p>}
      <form className="compact-form" onSubmit={upload}>
        <Field label="Тип документа">
          <SelectInput value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
            <option value="contract">Договор</option>
            <option value="external_pdf">Документ</option>
            <option value="attachment">Приложение</option>
          </SelectInput>
        </Field>
        {documentType === "contract" ? (
          <Field label="Номер договора">
            <TextInput value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} />
          </Field>
        ) : null}
        <input className="file-input" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {error ? <div className="form-error">{error}</div> : null}
        <IconButton icon={Upload}>Загрузить</IconButton>
      </form>
    </section>
  );
}

function CustomerResponsePanel({ request }) {
  const label = customerResponseLabel(request);
  const hasResponse = Boolean(request.customerResponseStatus);
  const tone = hasResponse ? statusClass(request.customerResponseStatus) : "warn";
  return (
    <section className="panel">
      <div className="panel-title"><h3>Ответ заказчика</h3></div>
      {hasResponse ? (
        <div className="stack">
          <div className={`note ${tone}`}>
            Статус заказчика: {label}
          </div>
          <div className="form-grid two">
            {request.customerNotificationNumber ? (
              <div className="kv"><span>Уведомление</span><strong>{request.customerNotificationNumber}</strong></div>
            ) : null}
            {request.customerApplicationNumber ? (
              <div className="kv"><span>Пакет документов</span><strong>{request.customerApplicationNumber}</strong></div>
            ) : null}
            {request.customerResponseAuthorName ? (
              <div className="kv"><span>Ответил</span><strong>{request.customerResponseAuthorName}</strong></div>
            ) : null}
            {request.customerResponseAt ? (
              <div className="kv"><span>Дата ответа</span><strong>{prettyDate(request.customerResponseAt)}</strong></div>
            ) : null}
          </div>
          {request.customerResponseText ? (
            <div className="mini-row vertical">
              <strong>Текст ответа</strong>
              <p>{executorVisibleText(request.customerResponseText)}</p>
            </div>
          ) : null}
          {request.customerResponseComment ? (
            <div className="mini-row vertical">
              <strong>Комментарий</strong>
              <p>{executorVisibleText(request.customerResponseComment)}</p>
            </div>
          ) : null}
          {request.customerResponseCompletedActions?.length ? (
            <div className="mini-row vertical">
              <strong>Выполненные действия</strong>
              <p>{request.customerResponseCompletedActions.map(executorVisibleText).join("\n")}</p>
            </div>
          ) : null}
        </div>
      ) : request.customerNotificationId ? (
        <div className="note warn">
          Документы отправлены заказчику. Ответ пока не поступил.
        </div>
      ) : (
        <p className="muted">Пакет документов еще не отправлен заказчику.</p>
      )}
    </section>
  );
}

function CustomerSendPanel({ request, documents = [], refreshRequest }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await api(`/api/requests/${request.id}/send-documents`, { method: "POST" });
      refreshRequest(data.request);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  const sent = request.status === "sent_to_customer" || Boolean(request.customerApplicationId);
  const activeDocuments = documents.filter((document) => document.status !== "revoked_by_executor");
  const pendingDocuments = activeDocuments.filter((document) => !isDocumentSent(request, document));
  const canSend = activeDocuments.length > 0 && (!sent || pendingDocuments.length > 0);

  return (
    <section className="panel">
      <div className="panel-title"><h3>Отправка документов</h3></div>
      {sent && pendingDocuments.length ? (
        <div className="note warn">
          Есть {pendingDocuments.length} документ(ов), которые еще не отправлены заказчику.
        </div>
      ) : sent ? (
        <div className="note good">
          Документы отправлены заказчику
          {request.customerApplicationNumber ? `: ${request.customerApplicationNumber}` : ""}.
        </div>
      ) : activeDocuments.length ? (
        <p className="muted">Документы загружены. Нажмите кнопку отправки, когда пакет готов для заказчика.</p>
      ) : (
        <p className="muted">Сначала загрузите PDF или Word-документ, затем отправьте пакет заказчику.</p>
      )}
      {error ? <div className="form-error">{error}</div> : null}
      <IconButton icon={Send} variant="primary" onClick={send} disabled={busy || !canSend}>
        {sent && !pendingDocuments.length ? "Документы отправлены" : "Отправить документы"}
      </IconButton>
    </section>
  );
}

function IntegrationPanel({ request, refreshRequest }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const submit = async (scope) => {
    setBusy(scope);
    setError("");
    try {
      const data = await api(`/api/integration/requests/${request.id}/submit`, { method: "POST", body: jsonBody({ scope }) });
      refreshRequest(data.request);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="panel">
      <div className="panel-title"><h3>Отправка в EPB Backend</h3></div>
      <div className={`chip ${riskClass(request.riskLevel)}`}>riskIndex {request.conclusion?.riskIndex ?? request.riskIndex ?? 0} · {request.riskLevel}</div>
      {error ? <div className="form-error">{error}</div> : null}
      <div className="actions-row">
        <IconButton icon={Send} onClick={() => submit("object")} disabled={Boolean(busy)}>
          Отправить объект
        </IconButton>
        <IconButton icon={ShieldCheck} variant="primary" onClick={() => submit("full")} disabled={Boolean(busy)}>
          Отправить пакет
        </IconButton>
      </div>
      {request.submissions?.length ? (
        <div className="mini-list">
          {request.submissions.map((item) => (
            <div className="mini-row" key={item.id}>
              <div><strong>{item.scope === "object" ? "Объект" : "Пакет"}</strong><span>{prettyDate(item.finishedAt)} · {item.steps?.length || 0} шаг(ов)</span></div>
              <span className={`chip ${item.status === "success" ? "good" : "bad"}`}>{item.status}</span>
            </div>
          ))}
        </div>
      ) : <p className="muted">Отправок еще не было</p>}
    </section>
  );
}

function CommentsPanel({ request, refreshRequest }) {
  const [text, setText] = useState("");
  const add = async () => {
    if (!text.trim()) return;
    const updated = await api(`/api/requests/${request.id}/comments`, { method: "POST", body: jsonBody({ text }) });
    setText("");
    refreshRequest(updated);
  };
  return (
    <section className="panel">
      <div className="panel-title"><h3>Замечания</h3></div>
      {request.comments?.length ? (
        <div className="mini-list">
          {request.comments.map((item) => (
            <div className="mini-row vertical" key={item.id}>
              <div><strong>{item.author}</strong><span>{prettyDate(item.createdAt)} · {item.status}</span></div>
              <p>{item.text}</p>
            </div>
          ))}
        </div>
      ) : <p className="muted">Замечаний нет</p>}
      <div className="reject-box">
        <TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder="Текст замечания" />
        <IconButton icon={Plus} onClick={add}>Добавить</IconButton>
      </div>
    </section>
  );
}

function HistoryPanel({ request }) {
  return (
    <section className="panel">
      <div className="panel-title"><h3>История действий</h3></div>
      {request.history?.length ? (
        <div className="timeline">
          {request.history.map((item) => (
            <div key={item.id}>
              <History size={16} />
              <div>
                <strong>{executorVisibleText(item.action)}</strong>
                <span>{item.authorName} · {prettyDate(item.createdAt)}</span>
                {item.details ? <p>{executorVisibleText(item.details)}</p> : null}
              </div>
            </div>
          ))}
        </div>
      ) : <p className="muted">История пуста</p>}
    </section>
  );
}

function TinyTable({ rows, columns, empty }) {
  if (!rows?.length) return <p className="muted">{empty}</p>;
  return (
    <div className="tiny-table">
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => <td key={column}>{row[column]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FilteredWorkList({ title, requests, kind, openRequest }) {
  const filtered = requests.filter((request) => {
    if (kind === "workcards") return request.workCard;
    if (kind === "protocols") return request.protocol;
    if (kind === "conclusions") return request.conclusion;
    return true;
  });
  return (
    <section className="page-stack">
      <div className="page-heading"><div><h2>{title}</h2><p>Данные формируются из заявок вашей организации</p></div></div>
      <section className="panel">
        {filtered.length ? <RequestTable requests={filtered} onOpen={openRequest} /> : <EmptyState title="Записей пока нет" />}
      </section>
    </section>
  );
}

function DocumentsView({ documents }) {
  return (
    <section className="page-stack">
      <div className="page-heading"><div><h2>Документы</h2><p>Реестр загруженных файлов</p></div></div>
      <section className="panel">
        {documents.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Файл</th><th>Тип</th><th>Версия</th><th>Загружен</th><th /></tr></thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>{doc.fileName}</td>
                    <td>{documentTypeLabels[doc.documentType] || doc.documentType}</td>
                    <td>{doc.version}</td>
                    <td>{prettyDate(doc.uploadedAt)}</td>
                    <td className="right"><a className="icon-only" href={doc.url} target="_blank" rel="noreferrer"><Eye size={18} /></a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="Документов пока нет" />}
      </section>
    </section>
  );
}

function NotificationsView({ notifications, refresh }) {
  const markAll = async () => {
    await api("/api/notifications/read-all", { method: "POST" });
    refresh();
  };
  return (
    <section className="page-stack">
      <div className="page-heading">
        <div><h2>Уведомления</h2><p>События по работам и документам</p></div>
        <IconButton icon={Check} onClick={markAll}>Прочитать все</IconButton>
      </div>
      <section className="panel">
        {notifications.length ? (
          <div className="mini-list">
            {notifications.map((item) => (
              <div className="mini-row vertical" key={item.id}>
                <div><strong>{executorVisibleText(item.title)}</strong><span>{prettyDate(item.createdAt)} · {item.requestNumber || ""}</span></div>
                <p>{executorVisibleText(item.body)}</p>
              </div>
            ))}
          </div>
        ) : <EmptyState title="Уведомлений пока нет" />}
      </section>
    </section>
  );
}

function ProfileView({ user, organization, users, refresh }) {
  const [form, setForm] = useState({ fullName: "", email: "", password: "", role: "executor_engineer" });
  const [error, setError] = useState("");
  const expert = user.role === "executor_expert";
  const createUser = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/api/users", { method: "POST", body: jsonBody(form) });
      setForm({ fullName: "", email: "", password: "", role: "executor_engineer" });
      refresh();
    } catch (err) {
      setError(messageFrom(err));
    }
  };
  return (
    <section className="page-stack">
      <div className="page-heading"><div><h2>Профиль</h2><p>{organization?.name}</p></div></div>
      <section className="panel">
        <div className="form-grid three">
          <div className="kv"><span>Пользователь</span><strong>{user.fullName}</strong></div>
          <div className="kv"><span>Email</span><strong>{user.email}</strong></div>
          <div className="kv"><span>Роль</span><strong>{user.roleLabel}</strong></div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-title"><h3>Пользователи организации</h3></div>
        {users.length ? (
          <div className="mini-list">
            {users.map((item) => (
              <div className="mini-row" key={item.id}>
                <div><strong>{item.fullName}</strong><span>{item.email}</span></div>
                <span className="chip neutral">{item.roleLabel}</span>
              </div>
            ))}
          </div>
        ) : null}
        {expert ? (
          <form className="compact-form" onSubmit={createUser}>
            <Field label="ФИО"><TextInput value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></Field>
            <Field label="Email"><TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
            <Field label="Пароль"><TextInput type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></Field>
            <Field label="Роль">
              <SelectInput value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="executor_engineer">Исполнитель / Полевой специалист</option>
                <option value="executor_expert">Эксперт / Начальник лаборатории</option>
              </SelectInput>
            </Field>
            {error ? <div className="form-error">{error}</div> : null}
            <IconButton icon={Users}>Создать пользователя</IconButton>
          </form>
        ) : null}
      </section>
    </section>
  );
}

export default function App() {
  const [boot, setBoot] = useState({ loading: true, hasUsers: false });
  const [session, setSession] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [dashboard, setDashboard] = useState(null);
  const [requests, setRequests] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [users, setUsers] = useState([]);
  const [filters, setFilters] = useState({ query: "", status: "" });
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [globalError, setGlobalError] = useState("");

  const selectedRequest = useMemo(
    () => requests.find((item) => item.id === selectedRequestId),
    [requests, selectedRequestId]
  );

  const loadProtected = async () => {
    const [dashboardData, requestData, documentData, notificationData, usersData] = await Promise.all([
      api("/api/dashboard"),
      api("/api/requests"),
      api("/api/documents"),
      api("/api/notifications"),
      api("/api/users")
    ]);
    setDashboard(dashboardData);
    setRequests(requestData.items || []);
    setDocuments(documentData.items || []);
    setNotifications(notificationData.items || []);
    setUsers(usersData.items || []);
  };

  useEffect(() => {
    const bootApp = async () => {
      try {
        const status = await api("/api/bootstrap/status");
        if (getToken()) {
          try {
            const data = await api("/api/auth/me");
            setSession(data);
            await loadProtected();
          } catch {
            setToken(null);
          }
        }
        setBoot({ loading: false, hasUsers: Boolean(status.hasUsers) });
      } catch (err) {
        setGlobalError(messageFrom(err));
        setBoot({ loading: false, hasUsers: false });
      }
    };
    bootApp();
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    const timer = window.setInterval(() => {
      loadProtected().catch(() => {});
    }, 10000);
    return () => window.clearInterval(timer);
  }, [session?.user?.id]);

  const handleAuth = async (data) => {
    setSession(data);
    setBoot({ loading: false, hasUsers: true });
    await loadProtected();
  };

  const refreshAll = async () => {
    try {
      await loadProtected();
    } catch (err) {
      setGlobalError(messageFrom(err));
    }
  };

  const refreshRequest = async (updated) => {
    if (updated?.id) {
      setRequests((items) => items.map((item) => item.id === updated.id ? updated : item));
      setSelectedRequestId(updated.id);
    }
    await refreshAll();
  };

  const openRequest = (id) => {
    setSelectedRequestId(id);
    setPage("detail");
  };

  const logout = () => {
    setToken(null);
    setSession(null);
    setDashboard(null);
    setRequests([]);
    setDocuments([]);
    setNotifications([]);
    setUsers([]);
    setPage("dashboard");
  };

  if (boot.loading) {
    return <div className="loading-screen"><RefreshCw className="spin" /> Загрузка</div>;
  }
  if (!session) return <LoginScreen onLogin={handleAuth} defaultMode={boot.hasUsers ? "login" : "register"} />;

  const pageNode = page === "dashboard"
    ? <Dashboard dashboard={dashboard} user={session.user} onCreate={() => setCreateOpen(true)} openRequest={openRequest} />
    : page === "requests"
      ? <RequestsView requests={requests} onCreate={() => setCreateOpen(true)} openRequest={openRequest} filters={filters} setFilters={setFilters} />
      : page === "detail"
        ? <DetailPage request={selectedRequest} user={session.user} documents={documents} refreshRequest={refreshRequest} setPage={setPage} />
        : page === "workcards"
          ? <FilteredWorkList title="Рабочие карты" requests={requests} kind="workcards" openRequest={openRequest} />
          : page === "protocols"
            ? <FilteredWorkList title="Проверка" requests={requests} kind="protocols" openRequest={openRequest} />
            : page === "conclusions"
              ? <FilteredWorkList title="Заключения" requests={requests} kind="conclusions" openRequest={openRequest} />
              : page === "documents"
                ? <DocumentsView documents={documents} />
                : page === "notifications"
                  ? <NotificationsView notifications={notifications} refresh={refreshAll} />
                  : <ProfileView user={session.user} organization={session.organization} users={users} refresh={refreshAll} />;

  return (
    <Shell
      user={session.user}
      organization={session.organization}
      page={page}
      setPage={setPage}
      onLogout={logout}
      notifications={notifications}
    >
      {globalError ? <div className="global-error">{globalError}<button onClick={() => setGlobalError("")}>×</button></div> : null}
      {pageNode}
      {createOpen ? (
        <CreateRequestModal
          onClose={() => setCreateOpen(false)}
          onCreated={(request) => {
            setCreateOpen(false);
            setRequests((items) => [request, ...items]);
            openRequest(request.id);
            refreshAll();
          }}
        />
      ) : null}
    </Shell>
  );
}
