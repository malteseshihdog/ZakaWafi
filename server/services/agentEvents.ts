import { EventEmitter } from "events";
import { randomUUID } from "crypto";

export interface AgentLogEvent {
  id: string;
  ts: number;
  agent: string;
  message: string;
  type: "info" | "success" | "error" | "thinking" | "warn";
  projectId?: string;
}

class AgentEventBus extends EventEmitter {
  private history: AgentLogEvent[] = [];
  private readonly MAX = 200;

  emit(event: string, payload: AgentLogEvent): boolean {
    if (event === "log") {
      this.history.push(payload);
      if (this.history.length > this.MAX) this.history.shift();
    }
    return super.emit(event, payload);
  }

  getHistory(since = 0): AgentLogEvent[] {
    return this.history.filter(e => e.ts > since);
  }

  log(agent: string, message: string, type: AgentLogEvent["type"] = "info", projectId?: string) {
    const event: AgentLogEvent = {
      id: randomUUID(),
      ts: Date.now(),
      agent,
      message,
      type,
      projectId,
    };
    this.emit("log", event);
    console.log(`[Agent:${agent}] ${message}`);
    return event;
  }
}

export const agentBus = new AgentEventBus();
agentBus.setMaxListeners(50);

// Emit system boot messages so the log panel shows activity on startup
setTimeout(() => {
  agentBus.log("System", "ZakaWafi AI Factory initialized", "success");
  agentBus.log("CEO", "All specialist agents on standby", "info");
  agentBus.log("System", "Gemini 2.5 Pro integration ready", "info");
}, 500);
