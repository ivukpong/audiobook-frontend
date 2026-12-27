"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { Pencil, RefreshCw, Search } from "lucide-react";
import type { AdminPurchase, PurchaseStatus } from "@/types";

const STATUSES: PurchaseStatus[] = [
  "PENDING",
  "COMPLETED",
  "FAILED",
  "REFUNDED",
];

const STATUS_STYLES: Record<PurchaseStatus, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  COMPLETED: "bg-brand-light text-brand",
  FAILED: "bg-red-100 text-red-600",
  REFUNDED: "bg-gray-100 text-gray-500",
};

const INPUT =
  "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

interface PurchasePage {
  items: AdminPurchase[];
  total: number;
  page: number;
  pageCount: number;
}

interface SyncPayment {
  reference: string;
  email: string | null;
  amount: number;
  currency: string;
}

interface SyncResult {
  checked: number;
  completed: SyncPayment[];
  needsReview: (SyncPayment & { reason: string })[];
}

const label = (status: string) => status[0] + status.slice(1).toLowerCase();

const money = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString()}`;

const formatDate = (value: string) =>
  new Date(value).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const errorMessage = (err: any, fallback: string) => {
  const message = err?.response?.data?.message;
  return Array.isArray(message) ? message.join(", ") : message || fallback;
};

function StatusBadge({ status }: { status: PurchaseStatus }) {
  return (
    <span
      className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {label(status)}
    </span>
  );
}

export default function PurchasesPanel({ onChange }: { onChange: () => void }) {
  const [data, setData] = useState<PurchasePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState({ search: "", status: "", page: 1 });
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [editing, setEditing] = useState<AdminPurchase | null>(null);
  const [form, setForm] = useState({
    status: "PENDING" as PurchaseStatus,
    amountPaid: "",
    paystackRef: "",
  });
  const [saving, setSaving] = useState(false);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const { data } = await api.get("/admin/purchases", {
        params: {
          page: query.page,
          search: query.search || undefined,
          status: query.status || undefined,
        },
      });
      if (request !== latestRequest.current) return;
      setData(data);
      setError("");
    } catch (err) {
      if (request !== latestRequest.current) return;
      setError(errorMessage(err, "Failed to load purchases"));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchInput.trim();
      setQuery((q) => (q.search === search ? q : { ...q, search, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const sync = async () => {
    setSyncing(true);
    try {
      const { data } = await api.post<SyncResult>("/admin/purchases/sync");
      setSyncResult(data);
      load();
      onChange();
    } catch (err) {
      toast.error(errorMessage(err, "Paystack sync failed"));
    } finally {
      setSyncing(false);
    }
  };

  const openEdit = (purchase: AdminPurchase) => {
    setForm({
      status: purchase.status,
      amountPaid: String(purchase.amountPaid),
      paystackRef: purchase.paystackRef,
    });
    setEditing(purchase);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await api.patch(`/admin/purchases/${editing.id}`, {
        status: form.status,
        amountPaid: Number(form.amountPaid),
        paystackRef: form.paystackRef.trim(),
      });
      toast.success("Purchase updated");
      setEditing(null);
      load();
      onChange();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update purchase"));
    } finally {
      setSaving(false);
    }
  };

  const editButton = (purchase: AdminPurchase) => (
    <button
      onClick={() => openEdit(purchase)}
      title="Edit purchase"
      aria-label={`Edit purchase by ${purchase.user.email}`}
      className="p-2 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 transition-colors"
    >
      <Pencil size={15} />
    </button>
  );

  const items = data?.items ?? [];

  return (
    <section className="bg-white border border-gray-200 rounded-xl overflow-hidden mt-10">
      <div className="px-5 py-4 border-b border-gray-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-gray-800">
            Purchases
            {data && (
              <span className="ml-2 text-sm font-normal text-gray-400">
                {data.total}
              </span>
            )}
          </h2>
          <button
            onClick={sync}
            disabled={syncing}
            className="flex items-center gap-2 border border-gray-200 text-gray-600 px-4 py-2 rounded-lg font-medium hover:bg-gray-50 transition-colors text-sm disabled:opacity-60"
          >
            <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
            {syncing ? "Checking Paystack..." : "Sync with Paystack"}
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer, book or reference"
              aria-label="Search purchases"
              className={`${INPUT} pl-9`}
            />
          </div>
          <select
            value={query.status}
            onChange={(e) =>
              setQuery((q) => ({ ...q, status: e.target.value, page: 1 }))
            }
            aria-label="Filter by status"
            className={`${INPUT} sm:w-44 bg-white`}
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {syncResult && (
        <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 text-sm text-gray-700">
          <div className="flex items-start justify-between gap-3">
            <p>
              Checked {syncResult.checked} successful Paystack payment
              {syncResult.checked === 1 ? "" : "s"}. Unlocked{" "}
              {syncResult.completed.length} purchase
              {syncResult.completed.length === 1 ? "" : "s"}.
            </p>
            <button
              onClick={() => setSyncResult(null)}
              className="text-gray-400 hover:text-gray-600"
            >
              Dismiss
            </button>
          </div>
          {syncResult.completed.length > 0 && (
            <ul className="mt-2 space-y-1">
              {syncResult.completed.map((p) => (
                <li key={p.reference} className="break-words">
                  {p.email} · {money(p.amount, p.currency)} · {p.reference}
                </li>
              ))}
            </ul>
          )}
          {syncResult.needsReview.length > 0 && (
            <>
              <p className="mt-3 font-medium text-amber-700">
                Needs your review
              </p>
              <ul className="mt-1 space-y-1">
                {syncResult.needsReview.map((p) => (
                  <li key={p.reference} className="break-words">
                    {p.email} · {money(p.amount, p.currency)} · {p.reference}:{" "}
                    {p.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {error ? (
        <div className="p-8 text-center text-sm text-gray-500">
          <p>{error}</p>
          <button
            onClick={load}
            className="mt-2 text-brand font-medium hover:underline"
          >
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className="p-8 text-center text-gray-400 text-sm">Loading...</div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-gray-400 text-sm">
          {query.search || query.status
            ? "No purchases match your filters."
            : "No purchases yet."}
        </div>
      ) : (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          <div className="sm:hidden divide-y divide-gray-50">
            {items.map((p) => (
              <div key={p.id} className="p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 truncate">
                      {p.user.name}
                    </p>
                    <p className="text-gray-500 truncate">{p.user.email}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <p className="text-gray-700 mt-2 truncate">{p.book.title}</p>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 text-gray-500">
                    <p>
                      {money(p.amountPaid, p.currency)} ·{" "}
                      {formatDate(p.createdAt)}
                    </p>
                    <p className="text-xs truncate">{p.paystackRef}</p>
                  </div>
                  {editButton(p)}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-400 text-xs uppercase">
                <tr>
                  {[
                    "Customer",
                    "Book",
                    "Amount",
                    "Status",
                    "Reference",
                    "Date",
                    "Actions",
                  ].map((h) => (
                    <th key={h} className="text-left px-5 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {items.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3 max-w-[220px]">
                      <p className="font-medium text-gray-900 truncate">
                        {p.user.name}
                      </p>
                      <p className="text-gray-500 truncate">{p.user.email}</p>
                    </td>
                    <td className="px-5 py-3 text-gray-700 max-w-[180px] truncate">
                      {p.book.title}
                    </td>
                    <td className="px-5 py-3 text-gray-700 whitespace-nowrap">
                      {money(p.amountPaid, p.currency)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3 text-gray-500">{p.paystackRef}</td>
                    <td className="px-5 py-3 text-gray-500 whitespace-nowrap">
                      {formatDate(p.createdAt)}
                    </td>
                    <td className="px-5 py-3">{editButton(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!error && data && data.pageCount > 1 && (
        <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-sm text-gray-500">
          <button
            onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
            disabled={loading || query.page <= 1}
            className="px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {data.page} of {data.pageCount}
          </span>
          <button
            onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
            disabled={loading || query.page >= data.pageCount}
            className="px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditing(null);
          }}
        >
          <form
            onSubmit={save}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-purchase-title"
            className="bg-white rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div>
              <h3
                id="edit-purchase-title"
                className="text-lg font-bold text-gray-900"
              >
                Edit purchase
              </h3>
              <p className="text-sm text-gray-500 mt-1 break-words">
                {editing.user.email} · {editing.book.title}
              </p>
            </div>
            <label className="block text-sm font-medium text-gray-700">
              Status
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    status: e.target.value as PurchaseStatus,
                  }))
                }
                className={`${INPUT} mt-1 bg-white font-normal`}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
              <span className="block mt-1 text-xs font-normal text-gray-500">
                Only Completed gives the customer access. To remove access from
                someone who paid, choose Refunded: a Paystack sync turns paid
                Pending or Failed purchases back to Completed. This does not
                send money back; refund them in Paystack.
              </span>
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Amount ({editing.currency})
              <input
                type="number"
                min="0"
                step="any"
                required
                value={form.amountPaid}
                onChange={(e) =>
                  setForm((f) => ({ ...f, amountPaid: e.target.value }))
                }
                className={`${INPUT} mt-1 font-normal`}
              />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Paystack reference
              <input
                type="text"
                required
                value={form.paystackRef}
                onChange={(e) =>
                  setForm((f) => ({ ...f, paystackRef: e.target.value }))
                }
                className={`${INPUT} mt-1 font-normal`}
              />
            </label>
            <div className="flex gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 bg-brand text-white py-2.5 rounded-lg font-medium hover:bg-brand-dark transition-colors disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={saving}
                className="px-5 py-2.5 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
