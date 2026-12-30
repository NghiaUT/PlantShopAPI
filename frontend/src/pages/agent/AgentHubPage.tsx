import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  KeyRound,
  ShieldAlert,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  createAgentToken,
  getAgentAuditLogs,
  getAgentTokens,
  revokeAgentToken,
} from '../../api/agent';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, formatVnd, getApiErrorMessage } from '../../lib/format';
import { VIETNAM_PHONE_REGEX } from '../../lib/pricing';
import {
  AgentScope,
  type AgentAuditLog,
  type AgentToken,
  type AgentTokenExpiryDays,
  type CreateAgentTokenPayload,
  type CreateAgentTokenResponse,
  type PaginationMeta,
} from '../../types/api';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Spinner,
} from '../../components/ui';

type QuickConnectClient = 'cursor' | 'vscode' | 'antigravity' | 'inspector';

const MAX_ACTIVE_TOKENS = 5;
const MCP_SERVER_URL = import.meta.env.VITE_MCP_URL || 'http://localhost:3001/mcp';

const CLIENT_LABELS: Record<QuickConnectClient, string> = {
  cursor: 'Cursor',
  vscode: 'VS Code',
  antigravity: 'Antigravity',
  inspector: 'MCP Inspector',
};

const SCOPE_LABELS: Record<AgentScope, string> = {
  [AgentScope.READ]: 'read — Đọc catalog, đơn hàng, kế hoạch, lịch chăm sóc',
  [AgentScope.PLAN]: 'plan — Tạo/sửa Shopping Plan, Care Plan, Wishlist',
  [AgentScope.ORDER]: 'order — Đặt & hủy đơn COD trong hạn mức an toàn',
};

function buildQuickConnectConfig(client: QuickConnectClient): string {
  if (client === 'vscode') {
    return JSON.stringify(
      {
        servers: {
          plantshop: {
            type: 'http',
            url: MCP_SERVER_URL,
            headers: {
              Authorization: 'Bearer <YOUR_PS_PAT_TOKEN>',
            },
          },
        },
      },
      null,
      2,
    );
  }

  if (client === 'inspector') {
    return JSON.stringify(
      {
        transport: 'streamable-http',
        url: MCP_SERVER_URL,
        headers: {
          Authorization: 'Bearer <YOUR_PS_PAT_TOKEN>',
        },
      },
      null,
      2,
    );
  }

  return JSON.stringify(
    {
      mcpServers: {
        plantshop: {
          url: MCP_SERVER_URL,
          headers: {
            Authorization: 'Bearer <YOUR_PS_PAT_TOKEN>',
          },
        },
      },
    },
    null,
    2,
  );
}

export function AgentHubPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [auditLogs, setAuditLogs] = useState<AgentAuditLog[]>([]);
  const [auditMeta, setAuditMeta] = useState<PaginationMeta | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [selectedTokenId, setSelectedTokenId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // 1-time raw token modal state (never persisted to localStorage)
  const [createdToken, setCreatedToken] = useState<CreateAgentTokenResponse | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AgentToken | null>(null);
  const [revoking, setRevoking] = useState(false);

  // Quick Connect client tab
  const [activeClient, setActiveClient] = useState<QuickConnectClient>('cursor');

  // Create PAT form states
  const [name, setName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<AgentTokenExpiryDays>(30);
  const [scopes, setScopes] = useState<AgentScope[]>([AgentScope.READ, AgentScope.PLAN]);
  const [shippingReceiverName, setShippingReceiverName] = useState('');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [maxOrdersPerDay, setMaxOrdersPerDay] = useState('3');
  const [maxOrderSubtotal, setMaxOrderSubtotal] = useState('2000000');
  const [allowUsePoints, setAllowUsePoints] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const hasOrderScope = scopes.includes(AgentScope.ORDER);
  const activeTokensCount = useMemo(() => tokens.filter((t) => t.isActive).length, [tokens]);

  const agentAuditLogRef = useRef<HTMLElement>(null);

  const scrollToAuditLogs = () => {
    agentAuditLogRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tokenList, auditRes] = await Promise.all([
        getAgentTokens(),
        getAgentAuditLogs({
          tokenId: selectedTokenId || undefined,
          page: auditPage,
          limit: 10,
        }),
      ]);
      setTokens(tokenList);
      setAuditLogs(auditRes.items);
      setAuditMeta(auditRes.meta);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tải dữ liệu Agent Hub',
        description: getApiErrorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }, [auditPage, selectedTokenId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleScope = (scope: AgentScope) => {
    setFormError(null);
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    );
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({ type: 'success', title: `Đã sao chép ${label}` });
    } catch {
      showToast({
        type: 'error',
        title: 'Không thể sao chép tự động',
        description: 'Vui lòng bôi đen và sao chép thủ công.',
      });
    }
  };

  const handleCreateToken = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Vui lòng nhập tên gợi nhớ cho Agent Token.');
      return;
    }
    if (trimmedName.length > 100) {
      setFormError('Tên token không được vượt quá 100 ký tự.');
      return;
    }
    if (scopes.length === 0) {
      setFormError('Vui lòng chọn ít nhất 1 scope (read, plan hoặc order).');
      return;
    }
    if (activeTokensCount >= MAX_ACTIVE_TOKENS) {
      setFormError(`Bạn đã đạt giới hạn tối đa ${MAX_ACTIVE_TOKENS} token đang hoạt động.`);
      return;
    }

    const payload: CreateAgentTokenPayload = {
      name: trimmedName,
      scopes,
      expiresInDays,
    };

    if (hasOrderScope) {
      if (!user?.isEmailVerified) {
        setFormError('Tài khoản cần xác thực email trước khi tạo token có scope order.');
        return;
      }

      const receiver = shippingReceiverName.trim();
      const phone = shippingPhone.trim();
      const address = shippingAddress.trim();
      const ordersPerDay = Number.parseInt(maxOrdersPerDay, 10);
      const subtotalLimit = Number.parseInt(maxOrderSubtotal, 10);

      if (receiver.length < 2 || receiver.length > 100) {
        setFormError('Tên người nhận cố định phải từ 2 đến 100 ký tự.');
        return;
      }
      if (!VIETNAM_PHONE_REGEX.test(phone)) {
        setFormError('Số điện thoại nhận hàng không hợp lệ (định dạng di động Việt Nam).');
        return;
      }
      if (address.length < 5 || address.length > 500) {
        setFormError('Địa chỉ nhận hàng cố định phải từ 5 đến 500 ký tự.');
        return;
      }
      if (Number.isNaN(ordersPerDay) || ordersPerDay < 1 || ordersPerDay > 10) {
        setFormError('Hạn mức số đơn/ngày phải nằm trong khoảng 1 đến 10.');
        return;
      }
      if (Number.isNaN(subtotalLimit) || subtotalLimit < 1000 || subtotalLimit > 5_000_000) {
        setFormError('Hạn mức giá trị đơn (subtotal) phải từ 1.000đ đến 5.000.000đ.');
        return;
      }

      payload.shippingReceiverName = receiver;
      payload.shippingPhone = phone;
      payload.shippingAddress = address;
      payload.maxOrdersPerDay = ordersPerDay;
      payload.maxOrderSubtotal = subtotalLimit;
      payload.allowUsePoints = allowUsePoints;
    }

    setSubmitting(true);
    try {
      const response = await createAgentToken(payload);
      setCreatedToken(response);
      setName('');
      setScopes([AgentScope.READ, AgentScope.PLAN]);
      setExpiresInDays(30);
      setShippingReceiverName('');
      setShippingPhone('');
      setShippingAddress('');
      setMaxOrdersPerDay('3');
      setMaxOrderSubtotal('2000000');
      setAllowUsePoints(false);
      showToast({
        type: 'success',
        title: 'Đã tạo Agent Token thành công',
        description: 'Hãy sao chép token ngay vì hệ thống chỉ hiển thị 1 lần.',
      });
      await loadData();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Không thể tạo Agent Token.');
      setFormError(msg);
      showToast({ type: 'error', title: 'Tạo token thất bại', description: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokeAgentToken(revokeTarget.id);
      showToast({
        type: 'success',
        title: 'Đã thu hồi Agent Token',
        description: `Token "${revokeTarget.name}" đã bị vô hiệu hóa ngay lập tức.`,
      });
      setRevokeTarget(null);
      await loadData();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể thu hồi token',
        description: getApiErrorMessage(err),
      });
    } finally {
      setRevoking(false);
    }
  };

  const quickConnectJson = useMemo(() => buildQuickConnectConfig(activeClient), [activeClient]);

  if (loading && tokens.length === 0) {
    return <Spinner label="Đang tải Agent Hub..." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            <Bot className="h-7 w-7 text-forest-800" />
            Agent Hub & Scoped PAT
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Quản lý Personal Access Token (PAT) cho AI Agent, cấu hình MCP client và theo dõi nhật ký thao tác.
          </p>
        </div>
        <Badge tone={activeTokensCount >= MAX_ACTIVE_TOKENS ? 'amber' : 'green'}>
          Đang hoạt động: {activeTokensCount} / {MAX_ACTIVE_TOKENS} token
        </Badge>
      </div>

      {/* Section 1: Create PAT Form */}
      <section className="rounded-2xl border border-border-warm bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-stone-900">
            <KeyRound className="h-5 w-5 text-forest-700" />
            Tạo Agent Token mới
          </h2>
          <span className="text-xs text-stone-500">
            Email:{' '}
            {user?.isEmailVerified ? (
              <span className="font-medium text-emerald-700">Đã xác thực</span>
            ) : (
              <span className="font-medium text-amber-700">Chưa xác thực</span>
            )}
          </span>
        </div>

        <form onSubmit={handleCreateToken} className="mt-5 space-y-5">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pat-name" className="block text-sm font-medium text-stone-700">
                Tên gợi nhớ <span className="text-red-500">*</span>
              </label>
              <input
                id="pat-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                placeholder="VD: Cursor Shopping Assistant"
                className="mt-1.5 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="pat-expiry" className="block text-sm font-medium text-stone-700">
                Thời hạn hiệu lực
              </label>
              <select
                id="pat-expiry"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value) as AgentTokenExpiryDays)}
                className="mt-1.5 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
              >
                <option value={7}>7 ngày</option>
                <option value={30}>30 ngày (khuyên dùng)</option>
                <option value={90}>90 ngày</option>
              </select>
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-stone-700">
              Phạm vi quyền (Scopes) <span className="text-red-500">*</span>
            </p>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
              {Object.values(AgentScope).map((scope) => {
                const checked = scopes.includes(scope);
                return (
                  <label
                    key={scope}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition-colors ${checked
                      ? 'border-forest-700 bg-sage-100/50 text-forest-900'
                      : 'border-border-warm bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(scope)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-forest-800 focus:ring-forest-700"
                    />
                    <span className="text-xs leading-relaxed">{SCOPE_LABELS[scope]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {hasOrderScope && (
            <div className="space-y-4 rounded-xl border border-forest-600/30 bg-sage-100/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-forest-900">
                  Cấu hình an toàn cho quyền đặt đơn COD (scope: order)
                </h3>
                <span className="text-xs text-stone-600">Bất biến sau khi tạo</span>
              </div>

              {!user?.isEmailVerified && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">
                      Tài khoản chưa xác thực email nên chưa thể tạo token có quyền đặt đơn.
                    </p>
                    <Link to="/account" className="mt-1 inline-block font-medium underline">
                      Đi tới trang Tài khoản để xác thực email
                    </Link>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ship-name" className="block text-xs font-medium text-stone-700">
                    Người nhận cố định <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="ship-name"
                    type="text"
                    value={shippingReceiverName}
                    onChange={(e) => setShippingReceiverName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ship-phone" className="block text-xs font-medium text-stone-700">
                    SĐT nhận hàng cố định <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="ship-phone"
                    type="text"
                    value={shippingPhone}
                    onChange={(e) => setShippingPhone(e.target.value)}
                    placeholder="0912345678"
                    className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ship-addr" className="block text-xs font-medium text-stone-700">
                  Địa chỉ giao hàng cố định <span className="text-red-500">*</span>
                </label>
                <input
                  id="ship-addr"
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="123 Đường Láng, Đống Đa, Hà Nội"
                  className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="max-orders" className="block text-xs font-medium text-stone-700">
                    Tối đa số đơn/ngày (GMT+7, 1–10)
                  </label>
                  <input
                    id="max-orders"
                    type="number"
                    min={1}
                    max={10}
                    value={maxOrdersPerDay}
                    onChange={(e) => setMaxOrdersPerDay(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="max-subtotal" className="block text-xs font-medium text-stone-700">
                    Hạn mức subtotal mỗi đơn (1.000 – 5.000.000đ)
                  </label>
                  <input
                    id="max-subtotal"
                    type="number"
                    min={1000}
                    max={5000000}
                    step={1000}
                    value={maxOrderSubtotal}
                    onChange={(e) => setMaxOrderSubtotal(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={allowUsePoints}
                  onChange={(e) => setAllowUsePoints(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-forest-800 focus:ring-forest-700"
                />
                Cho phép Agent sử dụng Green Points khi đặt đơn COD (mặc định tắt)
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <Button
              type="submit"
              loading={submitting}
              disabled={
                activeTokensCount >= MAX_ACTIVE_TOKENS || (hasOrderScope && !user?.isEmailVerified)
              }
            >
              <KeyRound className="h-4 w-4" />
              Tạo Agent Token
            </Button>
          </div>
        </form>
      </section>

      {/* Section 2: Active & Revoked PAT Table */}
      <section className="rounded-2xl border border-border-warm bg-white p-6">
        <h2 className="text-lg font-semibold text-stone-900">
          Danh sách Agent Token ({tokens.length})
        </h2>

        {tokens.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<KeyRound className="h-6 w-6" />}
              title="Chưa có Agent Token nào"
              description="Hãy tạo token đầu tiên ở biểu mẫu phía trên để kết nối AI Agent qua MCP."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {tokens.map((token) => {
              const isExpired = !token.revokedAt && new Date(token.expiresAt).getTime() <= Date.now();
              return (
                <div
                  key={token.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-border-warm p-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-stone-900">{token.name}</span>
                      <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs text-stone-600">
                        {token.tokenPrefix}...
                      </span>
                      {token.isActive ? (
                        <Badge tone="green">Hoạt động</Badge>
                      ) : token.revokedAt ? (
                        <Badge tone="red">Đã thu hồi</Badge>
                      ) : isExpired ? (
                        <Badge tone="amber">Hết hạn</Badge>
                      ) : (
                        <Badge tone="neutral">Không hoạt động</Badge>
                      )}
                      {token.scopes.map((sc) => (
                        <Badge key={sc} tone="blue">
                          {sc}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
                      <span>Tạo lúc: {formatDateTime(token.createdAt)}</span>
                      <span>Hết hạn: {formatDateTime(token.expiresAt)}</span>
                      <span>
                        Dùng lần cuối: {token.lastUsedAt ? formatDateTime(token.lastUsedAt) : 'Chưa dùng'}
                      </span>
                    </div>

                    {token.scopes.includes(AgentScope.ORDER) && token.shippingReceiverName && (
                      <p className="text-xs text-stone-600">
                        Giao tới: <span className="font-medium">{token.shippingReceiverName}</span> ({token.shippingPhone}) — {token.shippingAddress} • Tối đa{' '}
                        {token.maxOrdersPerDay ?? 3} đơn/ngày,{' '}
                        {formatVnd(token.maxOrderSubtotal ?? 2000000)}/đơn •{' '}
                        {token.allowUsePoints ? 'Cho phép dùng điểm' : 'Không dùng điểm'}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedTokenId(token.id);
                        setAuditPage(1);
                        scrollToAuditLogs();
                      }}
                    >
                      Xem nhật ký
                    </Button>
                    {token.isActive && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRevokeTarget(token)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        Thu hồi ngay
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Quick Connect JSON */}
      <section className="rounded-2xl border border-border-warm bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-stone-900">
              <Terminal className="h-5 w-5 text-forest-700" />
              Quick Connect MCP Config
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Sao chép cấu hình Streamable HTTP để kết nối với PlantShop MCP Server ({MCP_SERVER_URL}).
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleCopyText(quickConnectJson, `cấu hình ${CLIENT_LABELS[activeClient]}`)}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy JSON
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(Object.keys(CLIENT_LABELS) as QuickConnectClient[]).map((client) => (
            <Button
              key={client}
              type="button"
              size="sm"
              variant={activeClient === client ? 'primary' : 'outline'}
              onClick={() => setActiveClient(client)}
            >
              {CLIENT_LABELS[client]}
            </Button>
          ))}
        </div>

        <pre className="mt-3 overflow-x-auto rounded-xl border border-border-warm bg-stone-950 p-4 font-mono text-xs text-stone-100">
          {quickConnectJson}
        </pre>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p>
            <strong>Lưu ý về OAuth connectors:</strong> Personal Access Token (PAT) dùng header{' '}
            <code className="font-mono">Authorization: Bearer ps_pat_...</code> cho các client hỗ trợ
            Bearer header như Cursor, VS Code, Antigravity và MCP Inspector. Các remote connector chỉ
            hỗ trợ OAuth 2.1 (ví dụ một số connector web mặc định) sẽ không dùng được PAT tĩnh.
          </p>
        </div>
      </section>

      {/* Section 4: Agent Audit Logs */}
      <section className="rounded-2xl border border-border-warm bg-white p-6" ref={agentAuditLogRef}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-stone-900">
            <ShieldAlert className="h-5 w-5 text-forest-700" />
            Nhật ký Agent ({auditMeta?.totalItems ?? auditLogs.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc theo token"
              value={selectedTokenId}
              onChange={(e) => {
                setSelectedTokenId(e.target.value);
                setAuditPage(1);
              }}
              className="h-9 rounded-xl border border-border-warm bg-white px-3 text-xs text-stone-800 focus:border-forest-700 focus:outline-none"
            >
              <option value="">Tất cả token</option>
              {tokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.tokenPrefix}...)
                </option>
              ))}
            </select>
            {selectedTokenId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedTokenId('');
                  setAuditPage(1);
                }}
              >
                Xóa lọc
              </Button>
            )}
          </div>
        </div>

        <p className="mt-1 text-xs text-stone-500">
          Ghi nhận các thao tác đột biến (POST/PATCH/DELETE) và lỗi bảo mật/giới hạn (401/403/429).
        </p>

        {auditLogs.length === 0 ? (
          <p className="mt-6 text-center text-sm text-stone-500">
            Chưa có bản ghi nhật ký nào phù hợp.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-warm text-stone-500">
                  <th className="py-2.5 pr-3 font-medium">Thời gian</th>
                  <th className="py-2.5 pr-3 font-medium">Token</th>
                  <th className="py-2.5 pr-3 font-medium">MCP Tool</th>
                  <th className="py-2.5 pr-3 font-medium">Hành động</th>
                  <th className="py-2.5 pr-3 font-medium">Trạng thái</th>
                  <th className="py-2.5 font-medium">Tóm tắt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm/60">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="text-stone-700">
                    <td className="whitespace-nowrap py-2.5 pr-3 text-stone-500">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono">
                      {log.tokenPrefix}...
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-forest-800">
                      {log.mcpTool || '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      <span className="font-semibold">{log.method}</span> {log.path}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <Badge tone={log.statusCode >= 400 ? 'red' : 'green'}>
                        {log.statusCode}
                        {log.errorCode ? ` (${log.errorCode})` : ''}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-stone-600">{log.summary || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {auditMeta && auditMeta.totalPages > 1 && (
          <div className="mt-4">
            <Pagination
              meta={auditMeta}
              onPageChange={(nextPage) => setAuditPage(nextPage)}
            />
          </div>
        )}
      </section>

      {/* One-time Raw Token Modal */}
      <Modal
        open={createdToken !== null}
        onClose={() => setCreatedToken(null)}
        title="Agent Token đã được tạo"
        subtitle="Token nguyên bản chỉ hiển thị duy nhất một lần ngay bây giờ."
        footer={
          <Button variant="primary" onClick={() => setCreatedToken(null)}>
            Tôi đã lưu token
          </Button>
        }
      >
        {createdToken && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Hệ thống không lưu trữ token gốc và không thể hiển thị lại sau khi bạn đóng hộp thoại này.
              </p>
            </div>

            <div className="rounded-xl border border-border-warm bg-stone-50 p-3">
              <p className="text-xs font-medium text-stone-500">Token ({createdToken.name})</p>
              <p className="mt-1 break-all font-mono text-sm font-semibold text-forest-900">
                {createdToken.token}
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void handleCopyText(createdToken.token, 'Agent Token')}
            >
              <Copy className="h-4 w-4" />
              Sao chép Token ngay
            </Button>

            <div className="flex items-center gap-2 text-xs text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Scopes: {createdToken.scopes.join(', ')}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Revoke Confirmation Modal */}
      <Modal
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        title="Xác nhận thu hồi Agent Token"
        subtitle={revokeTarget ? `Token: ${revokeTarget.name} (${revokeTarget.tokenPrefix}...)` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevokeTarget(null)} disabled={revoking}>
              Hủy
            </Button>
            <Button
              variant="primary"
              loading={revoking}
              onClick={() => void handleConfirmRevoke()}
            >
              Thu hồi ngay
            </Button>
          </>
        }
      >
        <p className="text-sm text-stone-600">
          Sau khi thu hồi, mọi AI Agent hoặc MCP Client đang dùng token này sẽ bị từ chối truy cập ngay lập tức.
        </p>
      </Modal>
    </div>
  );
}
