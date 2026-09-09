'use client';

import { useState, useRef, useEffect } from 'react';
import NextLink from 'next/link';
import { SITE_MAP } from '@/lib/siteMap'; // adjust path to match your project (e.g. under src/)

function labelForPath(path) {
  return SITE_MAP.find((p) => p.path === path)?.label ?? path;
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: 'model', text: "Ask me a sports stat, or tell me where you're trying to go on the site." },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const nextMessages = [...messages, { role: 'user', text }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: nextMessages.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();

      // If the assistant called navigateToPage, attach a link chip instead of redirecting.
      const link = data.action === 'navigate' && data.path
        ? { path: data.path, label: labelForPath(data.path) }
        : null;

      setMessages((prev) => [...prev, { role: 'model', text: data.text, link }]);
    } catch (err) {
      console.error('Assistant error:', err);
      setMessages((prev) => [...prev, { role: 'model', text: 'Something went wrong — try again?' }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end">
      {open && (
        <div className="mb-3 w-[340px] max-w-[calc(100vw-2.5rem)] h-[460px] flex flex-col rounded-2xl border border-white/[0.08] bg-[#0f1117] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 h-12 border-b border-white/[0.08] bg-white/[0.02]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              <span className="text-sm font-semibold text-white">Assistant</span>
            </div>
            <button onClick={() => setOpen(false)} className="text-white/50 hover:text-white" aria-label="Close chat">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
            {messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-wrap
                  ${m.role === 'user' ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-white/[0.06] text-white/90 rounded-bl-sm'}`}>
                  {m.text}
                </div>

                {m.link && (
                  <NextLink
                    href={m.link.path}
                    className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/25 px-3 py-1.5 rounded-full transition-colors"
                  >
                    Go to {m.link.label}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
                    </svg>
                  </NextLink>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white/[0.06] px-3 py-2 rounded-2xl rounded-bl-sm flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-white/50 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/50 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/50 animate-bounce" />
                </div>
              </div>
            )}
          </div>

          <div className="p-2.5 border-t border-white/[0.08] flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask a stat or ask for a page…"
              className="flex-1 resize-none bg-white/[0.05] text-white placeholder-white/40 text-[13.5px] rounded-xl px-3 py-2 outline-none focus:ring-1 focus:ring-blue-500/60 max-h-24"
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              className="shrink-0 w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 flex items-center justify-center transition-colors"
              aria-label="Send message"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="white"><path d="M2 21l21-9L2 3v7l15 2-15 2z" /></svg>
            </button>
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        className="w-14 h-14 rounded-full bg-blue-600 hover:bg-blue-500 shadow-[0_4px_16px_-4px_rgba(37,99,235,0.7)] flex items-center justify-center transition-all"
        aria-label={open ? 'Close chat' : 'Open chat'}
      >
        {open ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
          </svg>
        )}
      </button>
    </div>
  );
}