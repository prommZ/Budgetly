"use client";

import { useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { AIConversationMessage } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import {
  Bot,
  Send,
  Trash2,
  Loader2,
  Sparkles,
  User as UserIcon,
  AlertCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { toast } from "sonner";

const SUGGESTED_QUESTIONS = [
  "How much did I spend this month?",
  "What is my biggest spending category?",
  "How much did I save this month?",
  "How much did I spend on food in the last three months?",
  "Can I afford a ₹15,000 purchase?",
  "What are my upcoming bills?",
  "How much do my subscriptions cost annually?",
  "How can I save ₹5,000 every month?",
  "What is my current net worth?",
  "How much debt do I have?",
  "Which financial goals are behind schedule?",
];

export default function AIAssistantPage() {
  const { user } = useAuthStore();
  const [messages, setMessages] = useState<AIConversationMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [configNotice, setConfigNotice] = useState<string | null>(null);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || !user || loading) return;

    const userMsg: AIConversationMessage = {
      id: `u_${crypto.randomUUID()}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          question: trimmed,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to reach AI assistant");
      }

      if (data.configMessage) {
        setConfigNotice(data.configMessage);
      } else {
        setConfigNotice(null);
      }

      const aiMsg: AIConversationMessage = {
        id: `a_${crypto.randomUUID()}`,
        role: "assistant",
        content: data.answer || "No response returned.",
        cards: data.cards,
        chartData: data.chartData,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to query AI assistant");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Budgetly AI Financial Assistant"
        description="Ask natural-language questions about your spending, budgets, bills, subscriptions, goals, and net worth."
        action={
          messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setMessages([]);
                setConfigNotice(null);
              }}
              className="rounded-xl text-xs"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Clear Conversation
            </Button>
          )
        }
      />

      <div className="space-y-4 flex flex-col flex-1">
        {configNotice && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500 text-xs flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{configNotice}</span>
          </div>
        )}

        {/* Suggested Prompts */}
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((q) => (
            <Button
              key={q}
              variant="outline"
              size="xs"
              disabled={loading}
              onClick={() => sendQuestion(q)}
              className="rounded-xl text-[11px] h-7 px-2.5 bg-card/60 hover:border-primary/40"
            >
              <Sparkles className="mr-1 h-3 w-3 text-primary" />
              {q}
            </Button>
          ))}
        </div>

        {/* Chat Area */}
        <Card className="glass-card border-border flex-1 flex flex-col min-h-[420px]">
          <CardContent className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-4 overflow-y-auto max-h-[540px] pr-1">
              {messages.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                    <Bot className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-bold">Ask Budgetly AI anything about your finances</h3>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Server-verified queries compute exact totals deterministically from your Firestore records before generating insights.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {msg.role === "assistant" && (
                      <div className="h-8 w-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}
                    <div
                      className={`max-w-[85%] space-y-3 rounded-2xl p-3.5 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary/40 border border-border text-foreground"
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>

                      {msg.cards && msg.cards.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                          {msg.cards.map((c, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl bg-card border border-border/80 space-y-0.5"
                            >
                              <span className="text-[9px] uppercase text-muted-foreground block">
                                {c.title}
                              </span>
                              <span className="text-sm font-bold text-foreground block">
                                {c.value}
                              </span>
                              {c.subtitle && (
                                <span className="text-[9px] text-muted-foreground block truncate">
                                  {c.subtitle}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {msg.chartData && msg.chartData.length > 0 && (
                        <div className="h-[150px] w-full bg-card/60 rounded-xl p-2 border border-border/60">
                          <ResponsiveContainer width="100%" height={135}>
                            <BarChart data={msg.chartData}>
                              <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                              <YAxis tick={{ fontSize: 9 }} />
                              <Tooltip formatter={(v: any) => formatCurrency(Number(v || 0))} />
                              <Bar dataKey="value" fill="#ff5b8a" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                    {msg.role === "user" && (
                      <div className="h-8 w-8 rounded-xl bg-secondary text-foreground flex items-center justify-center shrink-0">
                        <UserIcon className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                ))
              )}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>Analyzing your verified financial summary...</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuestion(input);
              }}
              className="flex items-center gap-2 pt-3 border-t border-border"
            >
              <Input
                data-testid="ai-chat-input"
                placeholder="Ask a financial question (e.g., How much did I spend on food in the last 3 months?)"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
                className="flex-1 rounded-xl bg-background/60"
              />
              <Button type="submit" data-testid="ai-chat-submit" disabled={loading || !input.trim()} className="rounded-xl">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
          <span>
            Privacy & Security: Requests are authenticated via Firebase ID Token and never allow AI to execute transactions.
          </span>
          <Badge variant="outline" className="text-[9px]">
            Deterministic Math + LLM Explanation
          </Badge>
        </div>
      </div>
    </>
  );
}
