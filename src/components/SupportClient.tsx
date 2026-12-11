"use client";

import { useMemo, useState } from "react";
import {
  Headphones,
  Send,
  MessageSquarePlus,
  AlertCircle,
  Search,
  History,
  Clock,
  Info,
  ArrowLeft,
} from "lucide-react";
import type { Locale } from "@/lib/i18n/dictionaries";
import { formatPhnomPenhDateTime } from "@/lib/datetime";

export interface TicketDTO {
  id: string;
  ticketNumber: string;
  category: string;
  orderNumber: string | null;
  subject: string;
  status: "OPEN" | "ANSWERED" | "CLOSED";
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    senderName: string;
    senderRole: "CUSTOMER" | "ADMIN";
    body: string;
    createdAt: string;
  }>;
}

export function SupportClient({
  initialTickets,
  initialSelectedTicketId,
  locale,
}: {
  initialTickets: TicketDTO[];
  initialSelectedTicketId?: string | null;
  locale: Locale;
}) {
  const [tickets, setTickets] = useState<TicketDTO[]>(initialTickets);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedTicketId && initialTickets.some((t) => t.id === initialSelectedTicketId)
      ? initialSelectedTicketId
      : null
  );
  const [search, setSearch] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);

  const [category, setCategory] = useState("Order");
  const [orderNumber, setOrderNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) ?? null,
    [tickets, selectedId]
  );

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) =>
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.orderNumber || "").toLowerCase().includes(q)
    );
  }, [tickets, search]);

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("create");
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          orderNumber: orderNumber.trim() || undefined,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create ticket.");
        return;
      }
      setTickets((prev) => [data.ticket, ...prev]);
      setSelectedId(data.ticket.id);
      setShowNewForm(false);
      setOrderNumber("");
      setSubject("");
      setMessage("");
    } finally {
      setBusy(null);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTicket) return;
    const text = replyDraft.trim();
    if (!text) return;
    setBusy("reply");
    try {
      const res = await fetch(`/api/support/tickets/${selectedTicket.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (res.ok) {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === selectedTicket.id
              ? { ...t, status: data.status, messages: [...t.messages, data.message] }
              : t
          )
        );
        setReplyDraft("");
      }
    } finally {
      setBusy(null);
    }
  }

  function renderCustomerMessageBody(body: string, ticketOrderNum: string | null) {
    if (ticketOrderNum && body.startsWith(ticketOrderNum)) {
      const rest = body.slice(ticketOrderNum.length).trim();
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex px-2.5 py-0.5 rounded-lg bg-indigo-200/80 text-indigo-800 font-mono font-extrabold text-xs">
            {ticketOrderNum}
          </span>
          <span className="font-semibold text-slate-800 whitespace-pre-wrap">{rest}</span>
        </div>
      );
    }
    return <p className="text-slate-800 whitespace-pre-wrap">{body}</p>;
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Headphones className="w-7 h-7 text-indigo-600" />
            {locale === "km" ? "ប្រអប់ជំនួយ (Support Box)" : "Support Box"}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {locale === "km"
              ? "មើលប្រវត្តិសំបុត្រជំនួយ ឬទាក់ទងមកកាន់ Telegram ផ្ទាល់។"
              : "View ticket updates, speed-up confirmations, or contact us directly on Telegram."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedId(null);
            setShowNewForm((v) => !v);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <MessageSquarePlus className="w-4 h-4" />
          {showNewForm ? "Back to Tickets" : "New Ticket"}
        </button>
      </div>

      {/* Direct Telegram Support Card */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-700 text-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="font-extrabold text-base flex items-center gap-2">
            <Send className="w-4 h-4" />
            {locale === "km" ? "ទំនាក់ទំនងផ្ទាល់តាម Telegram" : "Fast Support on Telegram"}
          </div>
          <p className="text-xs text-sky-100">
            {locale === "km"
              ? "មានបញ្ហាការបញ្ជាទិញ ឬការបញ្ចូលទឹកប្រាក់? ផ្ញើសារមកកាន់ក្រុមការងារផ្ទាល់ ឬចូលឆានែលដើម្បីទទួលដំណឹងថ្មីៗ។"
              : "Need quick help with an order or deposit? Message our support directly or join our official channel for updates."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href="https://t.me/Khmertech328"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-sky-800 text-xs font-extrabold hover:bg-sky-50 transition shadow-xs"
          >
            <Send className="w-3.5 h-3.5" />
            Chat @Khmertech328
          </a>
          <a
            href="https://t.me/khmertech_smm"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold transition"
          >
            Channel @khmertech_smm
          </a>
        </div>
      </div>

      {/* New Ticket Form (collapsible) */}
      {showNewForm && (
        <form
          onSubmit={createTicket}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="font-bold text-slate-900 flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-indigo-600" />
            Open New Ticket
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="Order">Order Issue</option>
                <option value="Refill">Refill / Drop</option>
                <option value="Payment">Payment / Add Funds</option>
                <option value="General">General Question</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Order Number (optional)
              </label>
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. KT-20261210-7DE8D5"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
            <input
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your request..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message *</label>
            <textarea
              rows={4}
              required
              minLength={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe how we can help..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy === "create"}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {busy === "create" ? "Submitting..." : "Submit"}
          </button>
        </form>
      )}

      {/* Detailed Ticket Thread View (matches Screenshot 3) */}
      {selectedTicket ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs">
                <Info className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {selectedTicket.subject}
                </h2>
                <div className="text-xs text-slate-500 font-mono">
                  #{selectedTicket.ticketNumber}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Ticket History
            </button>
          </div>

          <div className="space-y-4">
            {selectedTicket.messages.map((m) => {
              const isSupport = m.senderRole === "ADMIN";
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isSupport ? "items-start" : "items-end"}`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[85%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                      isSupport
                        ? "bg-emerald-50 border border-emerald-200 text-slate-800"
                        : "bg-sky-50 border border-sky-200 text-slate-900"
                    }`}
                  >
                    {isSupport ? (
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    ) : (
                      renderCustomerMessageBody(m.body, selectedTicket.orderNumber)
                    )}
                  </div>
                  <div className="mt-1 px-1 text-[11px] text-slate-500 flex items-center gap-2">
                    <span className="font-bold text-slate-700">
                      {isSupport ? "support" : m.senderName}
                    </span>
                    <span>{formatPhnomPenhDateTime(m.createdAt, locale)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedTicket.status !== "CLOSED" && (
            <form onSubmit={sendReply} className="pt-4 border-t border-slate-100 space-y-3">
              <textarea
                rows={3}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder="Write a follow-up message..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy === "reply" || !replyDraft.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
              >
                {busy === "reply" ? "Sending..." : "Submit"}
              </button>
            </form>
          )}
        </div>
      ) : (
        /* Ticket History List (matches Screenshot 2) */
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 font-extrabold text-lg text-slate-900">
            <History className="w-5 h-5 text-indigo-600" />
            <span>Ticket History</span>
          </div>

          <div className="flex">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              className="flex-1 px-4 py-2.5 rounded-l-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
            <span className="px-4 py-2.5 rounded-r-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex items-center justify-center">
              <Search className="w-4 h-4" />
            </span>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No support tickets yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => setSelectedId(ticket.id)}
                  className="w-full text-left rounded-2xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 p-4 transition flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono text-xs font-extrabold text-slate-700">
                      #{ticket.ticketNumber}
                    </div>
                    <div className="font-extrabold text-sm sm:text-base text-slate-900 truncate">
                      {ticket.subject}
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      {formatPhnomPenhDateTime(ticket.updatedAt, locale)}
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                      ticket.status === "ANSWERED"
                        ? "bg-emerald-600 text-white"
                        : ticket.status === "CLOSED"
                          ? "bg-slate-200 text-slate-700"
                          : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {ticket.status === "ANSWERED"
                      ? "Answered"
                      : ticket.status === "CLOSED"
                        ? "Closed"
                        : "New"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
